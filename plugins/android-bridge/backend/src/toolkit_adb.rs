use crate::{adb::Connection, local_preferences, read_system_query, stable_id, Device};
use serde::Deserialize;
use serde_json::Value;
use std::{
    collections::{BTreeMap, BTreeSet},
    net::IpAddr,
    path::{Path, PathBuf},
    time::Duration,
};

#[derive(Default)]
pub(crate) struct Catalog(BTreeMap<String, Profile>);

#[derive(Deserialize)]
struct File {
    version: u32,
    devices: BTreeMap<String, Profile>,
}

#[derive(Deserialize)]
struct Endpoint {
    serial: String,
    host: Option<String>,
}

#[derive(Deserialize)]
struct Profile {
    #[serde(flatten)]
    primary: Endpoint,
    identity: Option<String>,
    fallback: Option<Endpoint>,
}

impl Profile {
    fn registered_identity(&self) -> Option<&str> {
        self.identity.as_deref().filter(|identity| {
            !identity.is_empty() && identity.len() <= 128
                && !identity.chars().any(|c| c.is_whitespace() || c.is_control())
        })
    }
}

impl Catalog {
    pub fn load() -> Self {
        let path = std::env::var_os("FLOWHUB_TOOLKIT_ADB_CONFIG").map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".config/toolkit/adb-devices.json")));
        path.filter(|path| path.is_absolute()).map_or_else(Self::default, |path| Self::read(&path))
    }

    fn read(path: &Path) -> Self {
        let (Some(root), Some(filename)) = (path.parent(), path.file_name().and_then(|name| name.to_str())) else {
            return Self::default();
        };
        let Ok(Some(file)) = local_preferences::read::<File>(root, filename, 256 * 1024) else {
            return Self::default();
        };
        if file.version != 1 || file.devices.len() > 1024 {
            return Self::default();
        }
        Self(file.devices.into_iter().filter(|(name, _)| {
            !name.is_empty() && name.chars().count() <= 64 && !name.chars().any(char::is_control)
        }).collect())
    }

    pub fn mirror_routes(&self, identity: &str) -> Vec<Connection> {
        let mut routes=Vec::new();
        for profile in self.0.values().filter(|profile|profile.identity.as_deref()==Some(identity)) {
            for (endpoint,role) in [Some((&profile.primary,"primary")),profile.fallback.as_ref().map(|endpoint|(endpoint,"fallback"))].into_iter().flatten() {
                if endpoint.host.is_none() && is_tcp_endpoint(&endpoint.serial)
                    && !routes.iter().any(|route:&Connection|route.serial==endpoint.serial) {
                    routes.push(Connection{serial:endpoint.serial.clone(),state:"offline".into(),transport:"tcp".into(),
                        source:None,role:Some(role.into()),identity_verified:Some(false)});
                }
            }
        }
        routes.truncate(8);routes
    }

    pub fn mirror_identity(&self,id:&str)->Option<String> {
        self.0.values().find_map(|profile|{
            let identity=profile.identity.as_ref()?;
            let canonical=stable_id("adb","toolkit",identity)==id;
            let recorded=[Some(&profile.primary),profile.fallback.as_ref()].into_iter().flatten()
                .any(|endpoint|endpoint.host.is_none()&&stable_id("adb","",&endpoint.serial)==id);
            (canonical||recorded).then(||identity.clone())
        })
    }

    fn endpoint(&self, serial: &str) -> Option<(&str, &Profile, &'static str)> {
        let mut matches = self.0.iter().filter_map(|(name, profile)| {
            if profile.primary.host.is_none() && profile.primary.serial == serial {
                Some((name.as_str(), profile, "primary"))
            } else if profile.fallback.as_ref().is_some_and(|route| route.host.is_none() && route.serial == serial) {
                Some((name.as_str(), profile, "fallback"))
            } else {
                None
            }
        });
        let mut selected = matches.next()?;
        for next in matches {
            // Different aliases may name the same device and share an endpoint.
            let identity = selected.1.registered_identity()?;
            if next.1.registered_identity() != Some(identity) { return None; }
            if selected.2 == "fallback" && next.2 == "primary" { selected = next; }
        }
        Some(selected)
    }

    fn by_identity(&self, identity: &str) -> Option<&str> {
        self.0.iter().find_map(|(name, profile)| {
            (profile.registered_identity() == Some(identity)).then_some(name.as_str())
        })
    }
}

#[derive(Default)]
pub(crate) struct NetworkSources {
    tailscale_peers: BTreeSet<IpAddr>,
    easytier_listeners: BTreeSet<String>,
}

impl NetworkSources {
    pub fn read(devices: &[Device]) -> Self {
        let mut loopback = false;
        let mut remote = false;
        for info in devices.iter().filter_map(|device| device.adb.as_ref()) {
            let Some((host, _)) = tcp_address(&info.serial) else { continue; };
            loopback |= host.is_loopback();
            remote |= !host.is_loopback();
        }
        std::thread::scope(|scope| {
            let peers = scope.spawn(|| {
                if !remote { return BTreeSet::new(); }
                crate::adb::find_cli("tailscale").and_then(|path| {
                    read_system_query(path.to_str()?, &["status", "--json"], Duration::from_millis(900), 512 * 1024).ok()
                }).and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
                    .map_or_else(BTreeSet::new, |status| tailscale_peers(&status))
            });
            let listeners = if loopback {
                read_system_query("/usr/sbin/lsof", &["-nP", "-a", "-iTCP", "-sTCP:LISTEN", "-Fpcn"],
                    Duration::from_millis(900), 256 * 1024)
                    .ok().and_then(|bytes| String::from_utf8(bytes).ok())
                    .map_or_else(BTreeSet::new, |output| easytier_listeners(&output))
            } else {
                BTreeSet::new()
            };
            Self { tailscale_peers: peers.join().unwrap_or_default(), easytier_listeners: listeners }
        })
    }

    fn source(&self, serial: &str) -> Option<String> {
        let (host, port) = tcp_address(serial)?;
        if host.is_loopback() && (self.easytier_listeners.contains(serial)
            || self.easytier_listeners.contains(&format!("*:{port}"))) {
            return Some("easytier".into());
        }
        if !host.is_loopback() && self.tailscale_peers.contains(&host) {
            return Some("tailscale".into());
        }
        None
    }
}

fn tcp_address(serial: &str) -> Option<(IpAddr, u16)> {
    let (host, port) = serial.rsplit_once(':')?;
    let host = host.trim_start_matches('[').trim_end_matches(']').parse().ok()?;
    Some((host, port.parse().ok()?))
}

pub(crate) fn is_tcp_endpoint(serial:&str) -> bool { tcp_address(serial).is_some_and(|(_,port)|port>0) }

fn tailscale_peers(status: &Value) -> BTreeSet<IpAddr> {
    status["Peer"].as_object().into_iter().flat_map(|peers| peers.values())
        .flat_map(|peer| peer["TailscaleIPs"].as_array().into_iter().flatten())
        .filter_map(|ip| ip.as_str()?.parse().ok()).collect()
}

fn easytier_listeners(output: &str) -> BTreeSet<String> {
    let mut is_easytier = false;
    let mut listeners = BTreeSet::new();
    for line in output.lines() {
        if line.starts_with('p') {
            is_easytier = false;
        } else if let Some(command) = line.strip_prefix('c') {
            is_easytier = command == "easytier-core";
        } else if let Some(address) = line.strip_prefix('n').filter(|_| is_easytier) {
            listeners.insert(address.into());
        }
    }
    listeners
}

pub(crate) fn group(devices: Vec<Device>, catalog: &Catalog, network: &NetworkSources) -> Vec<Device> {
    let mut buckets: Vec<Vec<Device>> = Vec::new();
    let mut positions = BTreeMap::new();
    for mut device in devices {
        let info = device.adb.as_mut().expect("ADB row");
        let declared = catalog.endpoint(&info.serial).filter(|(_, profile, _)| {
            info.hardware_identity.as_deref().zip(profile.registered_identity())
                .is_none_or(|(actual, expected)| actual == expected)
        });
        // Use a unique registration for display when the live identity is temporarily unavailable.
        // Leave hardware_identity and identity_verified tied to this scan's readback.
        let observed = info.hardware_identity.as_deref();
        let identity = match observed {
            Some(actual) => catalog.by_identity(actual).map(|_| actual),
            None => declared.and_then(|(_, profile, _)| profile.registered_identity()),
        };
        info.shared_alias = declared.map(|(name, _, _)| name)
            .or_else(|| identity.and_then(|identity| catalog.by_identity(identity))).map(str::to_owned);
        info.connections = vec![Connection {
            serial: info.serial.clone(),
            state: info.state.clone(),
            transport: info.transport.clone(),
            source: network.source(&info.serial),
            role: declared.map(|(_, _, role)| role.into()),
            identity_verified: identity.filter(|_| info.state == "device")
                .map(|identity| observed == Some(identity)),
        }];
        if let Some(identity) = identity {
            let id = stable_id("adb", "toolkit", identity);
            info.legacy_ids.push(std::mem::replace(&mut device.id, id.clone()));
            let index = *positions.entry(id).or_insert_with(|| {
                buckets.push(Vec::new());
                buckets.len() - 1
            });
            buckets[index].push(device);
        } else {
            buckets.push(vec![device]);
        }
    }
    buckets.into_iter().map(|mut rows| {
        rows.sort_by_key(|row| {
            let info = row.adb.as_ref().expect("ADB row");
            (info.state != "device", info.connections[0].identity_verified == Some(false),
                row.battery.is_none(), info.connections[0].role.as_deref() != Some("primary"))
        });
        let mut primary = rows.remove(0);
        let info = primary.adb.as_mut().expect("ADB row");
        for other in rows {
            let other = other.adb.expect("ADB row");
            info.connections.extend(other.connections);
            info.legacy_ids.extend(other.legacy_ids);
        }
        info.connections.sort_by_key(|connection| match connection.role.as_deref() {
            Some("primary") => 0,
            Some("fallback") => 1,
            _ => 2,
        });
        primary
    }).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn mirror_alternatives_only_come_from_the_same_identity_and_local_adb_routes() {
        let catalog=Catalog(serde_json::from_value(json!({
            "phone":{"serial":"127.0.0.1:17354","identity":"A","fallback":{"serial":"100.64.0.2:1234"}},
            "remote":{"serial":"USB-A","host":"mac-mini","identity":"A"},
            "other":{"serial":"100.64.0.3:1234","identity":"B"}
        })).unwrap());
        assert_eq!(catalog.mirror_routes("A").iter().map(|r|r.serial.as_str()).collect::<Vec<_>>(),vec!["127.0.0.1:17354","100.64.0.2:1234"]);
        assert!(catalog.mirror_routes("UNKNOWN").is_empty());
        assert_eq!(catalog.mirror_identity(&stable_id("adb","","127.0.0.1:17354")).as_deref(),Some("A"));
        assert_eq!(catalog.mirror_identity(&stable_id("adb","toolkit","A")).as_deref(),Some("A"));
        assert!(catalog.mirror_identity("adb-unknown").is_none());
    }

    #[test]
    fn verified_phone_groups_registered_network_routes_and_local_usb() {
        let catalog = Catalog(serde_json::from_value(json!({
            "phone": {
                "serial": "127.0.0.1:17352",
                "identity": "DEVICE-A",
                "fallback": {"serial": "100.64.0.2:5555"}
            }
        })).unwrap());
        let sources = NetworkSources {
            tailscale_peers: tailscale_peers(&json!({"Peer":{"node":{"TailscaleIPs":["100.64.0.2"]}}})),
            easytier_listeners: easytier_listeners("p1\nceasytier-core\nn127.0.0.1:17352\np2\ncother\nn*:17354\n"),
        };
        let mut devices = crate::adb::parse(concat!(
            "List of devices attached\n",
            "127.0.0.1:17352 device model:Same_Phone\n",
            "100.64.0.2:5555 offline\n",
            "USB-A device usb:1-1 model:Same_Phone\n",
            "127.0.0.1:17354 device model:Same_Phone\n"
        )).unwrap();
        devices[2].adb.as_mut().unwrap().hardware_identity = Some("DEVICE-A".into());
        devices[2].battery = Some("73%".into());
        devices[3].adb.as_mut().unwrap().hardware_identity = Some("DEVICE-B".into());
        let rows = group(devices, &catalog, &sources);
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].id, stable_id("adb", "toolkit", "DEVICE-A"));
        assert_eq!(rows[0].battery.as_deref(), Some("73%"));
        let info = rows[0].adb.as_ref().unwrap();
        assert_eq!(info.shared_alias.as_deref(), Some("phone"));
        assert_eq!(info.legacy_ids.len(), 3);
        assert!(info.connections.iter().any(|c| c.transport == "usb" && c.state == "device"));
        assert!(info.connections.iter().any(|c| c.source.as_deref() == Some("easytier")
            && c.role.as_deref() == Some("primary") && c.identity_verified == Some(false)));
        assert!(info.connections.iter().any(|c| c.source.as_deref() == Some("tailscale") && c.state == "offline"));
        assert!(rows[1].adb.as_ref().unwrap().connections[0].source.is_none());
    }

    #[test]
    fn registered_phone_keeps_one_id_across_shared_routes_and_missing_readback() {
        let catalog = Catalog(serde_json::from_value(json!({
            "phone-main":{"serial":"127.0.0.1:17352","identity":"DEVICE-A"},
            "phone-remote":{"serial":"127.0.0.1:17354","identity":"DEVICE-A",
                "fallback":{"serial":"127.0.0.1:17352"}}
        })).unwrap());
        let devices = crate::adb::parse(concat!("List of devices attached\n",
            "127.0.0.1:17352 device model:Phone\n", "127.0.0.1:17354 offline\n")).unwrap();
        let sources = NetworkSources::default();
        let rows = group(devices.clone(), &catalog, &sources);
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].id, stable_id("adb", "toolkit", "DEVICE-A"));
        let info = rows[0].adb.as_ref().unwrap();
        assert_eq!(info.shared_alias.as_deref(), Some("phone-main"));
        assert_eq!(info.connections.len(), 2);
        assert_eq!(info.connections[0].role.as_deref(), Some("primary"));
        assert_eq!(info.connections[0].identity_verified, Some(false));
        assert!(info.hardware_identity.is_none());

        let mut verified = devices;
        verified[0].adb.as_mut().unwrap().hardware_identity = Some("DEVICE-A".into());
        let after = group(verified, &catalog, &sources);
        assert_eq!(after.len(), 1);
        assert_eq!(after[0].id, rows[0].id);
        assert_eq!(after[0].adb.as_ref().unwrap().connections[0].identity_verified, Some(true));
    }

    #[test]
    fn shared_endpoint_with_conflicting_registered_identities_stays_unassigned() {
        let catalog = Catalog(serde_json::from_value(json!({
            "phone":{"serial":"127.0.0.1:17352","identity":"DEVICE-A"},
            "other":{"serial":"127.0.0.1:17354","identity":"DEVICE-B",
                "fallback":{"serial":"127.0.0.1:17352"}}
        })).unwrap());
        let devices = crate::adb::parse(concat!("List of devices attached\n",
            "127.0.0.1:17352 device\n", "127.0.0.1:17354 offline\n")).unwrap();
        let rows = group(devices, &catalog, &NetworkSources::default());
        assert_eq!(rows.len(), 2);
        let unassigned = rows.iter().find(|row| row.id == stable_id("adb", "", "127.0.0.1:17352")).unwrap();
        assert!(unassigned.adb.as_ref().unwrap().shared_alias.is_none());
    }

    #[test]
    fn mismatched_endpoint_does_not_inherit_shared_name_or_join_group() {
        let catalog = Catalog(serde_json::from_value(json!({
            "phone": {"serial":"127.0.0.1:17352","identity":"DEVICE-A"}
        })).unwrap());
        let mut devices = crate::adb::parse("List of devices attached\n127.0.0.1:17352 device\nUSB-A device usb:1-1\n").unwrap();
        devices[0].adb.as_mut().unwrap().hardware_identity = Some("DEVICE-B".into());
        devices[1].adb.as_mut().unwrap().hardware_identity = Some("DEVICE-A".into());
        let rows = group(devices, &catalog, &NetworkSources::default());
        assert_eq!(rows.len(), 2);
        assert!(rows[0].adb.as_ref().unwrap().shared_alias.is_none());
        assert_eq!(rows[1].adb.as_ref().unwrap().shared_alias.as_deref(), Some("phone"));
    }
}

use serde::Serialize;

/// macOS `kCGNullDirectDisplay`
#[cfg(target_os = "macos")]
const NULL_DISPLAY: u32 = 0;
/// macOS `kCGConfigurePermanently`（写入系统显示配置，与系统设置行为一致）
#[cfg(target_os = "macos")]
const CONFIGURE_PERMANENTLY: u32 = 2;

#[cfg(target_os = "macos")]
#[repr(C)]
#[derive(Clone, Copy, Debug)]
struct CGPoint {
    x: f64,
    y: f64,
}

#[cfg(target_os = "macos")]
#[repr(C)]
#[derive(Clone, Copy, Debug)]
struct CGSize {
    width: f64,
    height: f64,
}

#[cfg(target_os = "macos")]
#[repr(C)]
#[derive(Clone, Copy, Debug)]
struct CGRect {
    origin: CGPoint,
    size: CGSize,
}

#[cfg(target_os = "macos")]
#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGGetOnlineDisplayList(max_displays: u32, online_displays: *mut u32, display_count: *mut u32) -> i32;
    fn CGDisplayIsOnline(display: u32) -> u32;
    fn CGDisplayIsMain(display: u32) -> u32;
    fn CGDisplayIsInMirrorSet(display: u32) -> u32;
    fn CGDisplayMirrorsDisplay(display: u32) -> u32;
    fn CGDisplayBounds(display: u32) -> CGRect;
    fn CGBeginDisplayConfiguration(config: *mut *mut std::ffi::c_void) -> i32;
    fn CGConfigureDisplayMirrorOfDisplay(
        config: *mut std::ffi::c_void,
        display: u32,
        master: u32,
    ) -> i32;
    fn CGConfigureDisplayOrigin(
        config: *mut std::ffi::c_void,
        display: u32,
        x: i32,
        y: i32,
    ) -> i32;
    fn CGCompleteDisplayConfiguration(config: *mut std::ffi::c_void, option: u32) -> i32;
    fn CGCancelDisplayConfiguration(config: *mut std::ffi::c_void) -> i32;
}

/// 单台在线显示器的拓扑与几何快照，供纯函数测试与决策复用。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DisplayNode {
    pub id: u32,
    pub is_main: bool,
    pub mirror_master: u32,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

/// 返回给前端的在线显示器布局信息。
#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DisplayPlacement {
    pub native_id: u32,
    pub is_main: bool,
    pub mirrored: bool,
    pub mirror_master_id: Option<u32>,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

/// 返回给前端的显示器镜像与主屏状态。
#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MirrorState {
    pub supported: bool,
    pub online_count: usize,
    pub is_main: bool,
    pub mirrored: bool,
    pub mirror_master_id: Option<u32>,
    pub can_toggle: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    pub can_set_main: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub set_main_reason: Option<String>,
    pub displays: Vec<DisplayPlacement>,
}

/// 单条镜像配置动作：将 `display` 的镜像主屏设为 `master`（`0` 表示扩展模式）。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct MirrorAction {
    pub display: u32,
    pub master: u32,
}

/// 单条主屏坐标平移配置动作：将 `display` 左上角设为 `(x, y)`。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct OriginAction {
    pub display: u32,
    pub x: i32,
    pub y: i32,
}

/// 纯函数：根据当前在线显示器拓扑与目标 `mirrored` 布尔值计算需要应用的 CoreGraphics 动作。
pub fn plan_mirror_change(
    nodes: &[DisplayNode],
    target_id: u32,
    mirrored: bool,
) -> Result<Vec<MirrorAction>, String> {
    if nodes.len() < 2 {
        return Err("需要连接至少两台显示器才能切换镜像或扩展".into());
    }
    let Some(target) = nodes.iter().find(|node| node.id == target_id) else {
        return Err("未找到目标显示器，请刷新设备列表后重试".into());
    };
    let main_id = nodes
        .iter()
        .find(|node| node.is_main)
        .map(|node| node.id)
        .unwrap_or(nodes[0].id);

    let mut actions = Vec::new();
    if mirrored {
        if target.id == main_id {
            // 在主屏上开启镜像：将其余在线屏幕镜像到主屏。
            for node in nodes {
                if node.id != main_id && node.mirror_master != main_id {
                    actions.push(MirrorAction {
                        display: node.id,
                        master: main_id,
                    });
                }
            }
        } else if target.mirror_master != main_id {
            actions.push(MirrorAction {
                display: target.id,
                master: main_id,
            });
        }
    } else if target.mirror_master != 0 {
        actions.push(MirrorAction {
            display: target.id,
            master: 0,
        });
    } else {
        // 当前屏幕是被镜像的主屏：解除所有镜像它的从屏。
        for node in nodes {
            if node.mirror_master == target.id {
                actions.push(MirrorAction {
                    display: node.id,
                    master: 0,
                });
            }
        }
    }
    Ok(actions)
}

/// 纯函数：计算将 `target_id` 设为主显示器（平移至 `(0, 0)` 并保留相对位置）的动作。
pub fn plan_set_main(
    nodes: &[DisplayNode],
    target_id: u32,
) -> Result<Vec<OriginAction>, String> {
    if nodes.len() < 2 {
        return Err("需要连接至少两台显示器才能切换主屏".into());
    }
    let Some(target) = nodes.iter().find(|node| node.id == target_id) else {
        return Err("未找到目标显示器，请刷新设备列表后重试".into());
    };
    if nodes.iter().any(|node| node.mirror_master != 0) {
        return Err("请先切换回扩展模式，再设置主显示器".into());
    }
    if target.is_main && target.x == 0 && target.y == 0 {
        return Ok(Vec::new());
    }
    let dx = target.x;
    let dy = target.y;
    Ok(nodes
        .iter()
        .map(|node| OriginAction {
            display: node.id,
            x: node.x.saturating_sub(dx),
            y: node.y.saturating_sub(dy),
        })
        .collect())
}

/// 纯函数：从拓扑快照提取目标显示器的 `MirrorState`（含全部在线屏位置与主屏可设性）。
pub fn describe_mirror_state(nodes: &[DisplayNode], target_id: u32) -> MirrorState {
    let online_count = nodes.len();
    let any_mirrored = nodes.iter().any(|node| node.mirror_master != 0);
    let displays: Vec<DisplayPlacement> = nodes
        .iter()
        .map(|node| {
            let followers = nodes
                .iter()
                .any(|other| other.id != node.id && other.mirror_master == node.id);
            DisplayPlacement {
                native_id: node.id,
                is_main: node.is_main,
                mirrored: node.mirror_master != 0 || followers,
                mirror_master_id: (node.mirror_master != 0).then_some(node.mirror_master),
                x: node.x,
                y: node.y,
                width: node.width,
                height: node.height,
            }
        })
        .collect();

    let Some(target) = nodes.iter().find(|node| node.id == target_id) else {
        return MirrorState {
            supported: true,
            online_count,
            is_main: false,
            mirrored: false,
            mirror_master_id: None,
            can_toggle: false,
            reason: Some("当前未检测到该显示器在线".into()),
            can_set_main: false,
            set_main_reason: Some("当前未检测到该显示器在线".into()),
            displays,
        };
    };
    let followers = nodes
        .iter()
        .any(|node| node.id != target.id && node.mirror_master == target.id);
    let mirrored = target.mirror_master != 0 || followers;
    let can_toggle = online_count >= 2;
    let (can_set_main, set_main_reason) = if online_count < 2 {
        (false, Some("单屏默认为主显示器".into()))
    } else if any_mirrored {
        (false, Some("请先切换回扩展模式".into()))
    } else if target.is_main {
        (false, Some("当前为主显示器".into()))
    } else {
        (true, None)
    };
    MirrorState {
        supported: true,
        online_count,
        is_main: target.is_main,
        mirrored,
        mirror_master_id: (target.mirror_master != 0).then_some(target.mirror_master),
        can_toggle,
        reason: if can_toggle {
            None
        } else {
            Some("需要连接至少两台显示器".into())
        },
        can_set_main,
        set_main_reason,
        displays,
    }
}

#[cfg(target_os = "macos")]
fn online_nodes() -> Result<Vec<DisplayNode>, String> {
    let mut ids = [0u32; 32];
    let mut count: u32 = 0;
    let status = unsafe { CGGetOnlineDisplayList(ids.len() as u32, ids.as_mut_ptr(), &mut count) };
    if status != 0 {
        return Err(format!("读取显示器列表失败（错误码 {status}）"));
    }
    let mut nodes = Vec::new();
    for &id in &ids[..count.min(ids.len() as u32) as usize] {
        if unsafe { CGDisplayIsOnline(id) } == 0 {
            continue;
        }
        let in_mirror = unsafe { CGDisplayIsInMirrorSet(id) } != 0;
        let mirror_master = if in_mirror {
            let master = unsafe { CGDisplayMirrorsDisplay(id) };
            if master == NULL_DISPLAY {
                0
            } else {
                master
            }
        } else {
            0
        };
        let bounds = unsafe { CGDisplayBounds(id) };
        nodes.push(DisplayNode {
            id,
            is_main: unsafe { CGDisplayIsMain(id) } != 0,
            mirror_master,
            x: bounds.origin.x.round() as i32,
            y: bounds.origin.y.round() as i32,
            width: bounds.size.width.max(0.0).round() as u32,
            height: bounds.size.height.max(0.0).round() as u32,
        });
    }
    Ok(nodes)
}

#[cfg(target_os = "macos")]
pub fn get_state(native_display_id: u32) -> Result<MirrorState, String> {
    let nodes = online_nodes()?;
    Ok(describe_mirror_state(&nodes, native_display_id))
}

#[cfg(target_os = "macos")]
pub fn set_mirrored(native_display_id: u32, mirrored: bool) -> Result<MirrorState, String> {
    let nodes = online_nodes()?;
    let actions = plan_mirror_change(&nodes, native_display_id, mirrored)?;
    if !actions.is_empty() {
        let mut config: *mut std::ffi::c_void = std::ptr::null_mut();
        let begin = unsafe { CGBeginDisplayConfiguration(&mut config) };
        if begin != 0 || config.is_null() {
            return Err(format!("无法开始显示器配置（错误码 {begin}）"));
        }
        for action in &actions {
            let status = unsafe {
                CGConfigureDisplayMirrorOfDisplay(config, action.display, action.master)
            };
            if status != 0 {
                unsafe {
                    CGCancelDisplayConfiguration(config);
                }
                return Err(format!("设置显示器镜像失败（错误码 {status}）"));
            }
        }
        let complete = unsafe { CGCompleteDisplayConfiguration(config, CONFIGURE_PERMANENTLY) };
        if complete != 0 {
            return Err(format!("应用显示器配置失败（错误码 {complete}）"));
        }
    }
    get_state(native_display_id)
}

#[cfg(target_os = "macos")]
pub fn set_main_display(native_display_id: u32) -> Result<MirrorState, String> {
    let nodes = online_nodes()?;
    let actions = plan_set_main(&nodes, native_display_id)?;
    if !actions.is_empty() {
        let mut config: *mut std::ffi::c_void = std::ptr::null_mut();
        let begin = unsafe { CGBeginDisplayConfiguration(&mut config) };
        if begin != 0 || config.is_null() {
            return Err(format!("无法开始显示器配置（错误码 {begin}）"));
        }
        for action in &actions {
            let status = unsafe {
                CGConfigureDisplayOrigin(config, action.display, action.x, action.y)
            };
            if status != 0 {
                unsafe {
                    CGCancelDisplayConfiguration(config);
                }
                return Err(format!("设置主显示器失败（错误码 {status}）"));
            }
        }
        let complete = unsafe { CGCompleteDisplayConfiguration(config, CONFIGURE_PERMANENTLY) };
        if complete != 0 {
            return Err(format!("应用主显示器配置失败（错误码 {complete}）"));
        }
    }
    get_state(native_display_id)
}

#[cfg(not(target_os = "macos"))]
pub fn get_state(_native_display_id: u32) -> Result<MirrorState, String> {
    Ok(MirrorState {
        supported: false,
        online_count: 0,
        is_main: false,
        mirrored: false,
        mirror_master_id: None,
        can_toggle: false,
        reason: Some("显示器管理仅支持 macOS".into()),
        can_set_main: false,
        set_main_reason: Some("显示器管理仅支持 macOS".into()),
        displays: Vec::new(),
    })
}

#[cfg(not(target_os = "macos"))]
pub fn set_mirrored(_native_display_id: u32, _mirrored: bool) -> Result<MirrorState, String> {
    Err("显示器镜像切换仅支持 macOS".into())
}

#[cfg(not(target_os = "macos"))]
pub fn set_main_display(_native_display_id: u32) -> Result<MirrorState, String> {
    Err("设置主显示器仅支持 macOS".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn node(id: u32, is_main: bool, mirror_master: u32, x: i32, y: i32, w: u32, h: u32) -> DisplayNode {
        DisplayNode {
            id,
            is_main,
            mirror_master,
            x,
            y,
            width: w,
            height: h,
        }
    }

    #[test]
    fn single_display_cannot_toggle_mirror_or_set_main() {
        let nodes = [node(1, true, 0, 0, 0, 1512, 982)];
        let state = describe_mirror_state(&nodes, 1);
        assert!(!state.can_toggle);
        assert!(!state.mirrored);
        assert!(!state.can_set_main);
        assert_eq!(state.displays.len(), 1);
        assert!(plan_mirror_change(&nodes, 1, true).is_err());
        assert!(plan_set_main(&nodes, 1).is_err());
    }

    #[test]
    fn secondary_display_mirrors_to_main_and_extends_back() {
        let extended = [
            node(1, true, 0, 0, 0, 1512, 982),
            node(3, false, 0, 1512, 0, 1920, 1080),
        ];
        assert_eq!(
            plan_mirror_change(&extended, 3, true).unwrap(),
            vec![MirrorAction {
                display: 3,
                master: 1
            }]
        );
        let mirrored = [
            node(1, true, 0, 0, 0, 1512, 982),
            node(3, false, 1, 0, 0, 1920, 1080),
        ];
        assert!(describe_mirror_state(&mirrored, 1).mirrored);
        assert!(describe_mirror_state(&mirrored, 3).mirrored);
        assert!(!describe_mirror_state(&mirrored, 3).can_set_main);
        assert_eq!(
            plan_mirror_change(&mirrored, 3, false).unwrap(),
            vec![MirrorAction {
                display: 3,
                master: 0
            }]
        );
        // 在主屏上取消镜像会解除所有从屏
        assert_eq!(
            plan_mirror_change(&mirrored, 1, false).unwrap(),
            vec![MirrorAction {
                display: 3,
                master: 0
            }]
        );
    }

    #[test]
    fn main_display_mirror_applies_to_all_other_online_displays() {
        let extended = [
            node(1, true, 0, 0, 0, 1512, 982),
            node(3, false, 0, 1512, 0, 1920, 1080),
            node(5, false, 0, -1920, 0, 1920, 1080),
        ];
        assert_eq!(
            plan_mirror_change(&extended, 1, true).unwrap(),
            vec![
                MirrorAction {
                    display: 3,
                    master: 1
                },
                MirrorAction {
                    display: 5,
                    master: 1
                },
            ]
        );
    }

    #[test]
    fn set_main_translates_origins_preserving_relative_layout() {
        let extended = [
            node(1, true, 0, 0, 0, 1512, 982),
            node(3, false, 0, -204, -1080, 1920, 1080),
        ];
        assert!(describe_mirror_state(&extended, 3).can_set_main);
        assert!(!describe_mirror_state(&extended, 1).can_set_main);
        assert_eq!(plan_set_main(&extended, 1).unwrap(), vec![]);
        assert_eq!(
            plan_set_main(&extended, 3).unwrap(),
            vec![
                OriginAction {
                    display: 1,
                    x: 204,
                    y: 1080
                },
                OriginAction {
                    display: 3,
                    x: 0,
                    y: 0
                },
            ]
        );
    }

    #[test]
    fn set_main_rejects_mirrored_topology() {
        let mirrored = [
            node(1, true, 0, 0, 0, 1512, 982),
            node(3, false, 1, 0, 0, 1920, 1080),
        ];
        assert!(plan_set_main(&mirrored, 3).is_err());
    }
}

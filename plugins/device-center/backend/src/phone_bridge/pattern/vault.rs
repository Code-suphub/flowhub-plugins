use super::super::Phone;
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::{self, Read},
    os::unix::fs::{MetadataExt, OpenOptionsExt},
    path::PathBuf,
};
use zeroize::{Zeroize, Zeroizing};

type Result<T> = std::result::Result<T, &'static str>;
const UNREADABLE: &str = "无法读取保存的图案";
const MAX_RECORD_BYTES: u64 = 4096;

#[derive(Deserialize, Serialize)]
struct Record {
    version: u8,
    binding: String,
    pattern: Vec<u8>,
}

impl Drop for Record {
    fn drop(&mut self) { self.pattern.zeroize(); }
}

pub(super) struct Vault {
    root: PathBuf,
    filename: String,
    binding: String,
}

fn valid_pattern(pattern: &[u8]) -> bool {
    let mut visited = 0u16;
    (4..=9).contains(&pattern.len()) && pattern.iter().all(|&point| {
        if point > 8 || visited & (1 << point) != 0 {
            return false;
        }
        visited |= 1 << point;
        true
    })
}

fn filename(phone: &Phone) -> String {
    format!("k80-pattern-{}.json", phone.id)
}

pub(super) fn forget(phone: &Phone) -> Result<()> {
    let root = super::super::root().map_err(|_| "找不到外设中心数据目录")?;
    remove(&root.join(filename(phone)))
}

fn remove(path: &std::path::Path) -> Result<()> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(_) => Err("无法移除保存的图案"),
    }
}

impl Vault {
    pub(super) fn new(phone: &Phone) -> Option<Self> {
        let identity = &phone.adb_recovery.as_ref()?.identity;
        Some(Self {
            root: super::super::root().ok()?,
            filename: filename(phone),
            binding: format!("{}:{identity}", phone.id),
        })
    }

    fn record(&self) -> Result<Option<Record>> {
        let file = match fs::OpenOptions::new().read(true).custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK)
            .open(self.root.join(&self.filename)) {
            Ok(file) => file,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(_) => return Err(UNREADABLE),
        };
        let metadata = file.metadata().map_err(|_| UNREADABLE)?;
        if !metadata.is_file() || metadata.uid() != unsafe { libc::geteuid() }
            || metadata.mode() & 0o077 != 0 || metadata.len() > MAX_RECORD_BYTES
        {
            return Err(UNREADABLE);
        }
        let mut bytes = Zeroizing::new(Vec::new());
        file.take(MAX_RECORD_BYTES + 1).read_to_end(&mut bytes).map_err(|_| UNREADABLE)?;
        if bytes.len() as u64 > MAX_RECORD_BYTES { return Err(UNREADABLE); }
        let record: Record = serde_json::from_slice(&bytes).map_err(|_| UNREADABLE)?;
        if record.version != 2 || record.binding != self.binding || !valid_pattern(&record.pattern) {
            return Err(UNREADABLE);
        }
        Ok(Some(record))
    }

    pub(super) fn state(&self) -> &'static str {
        match self.record() {
            Ok(None) => "empty",
            Ok(Some(_)) => "ready",
            Err(_) => "unreadable",
        }
    }

    pub(super) fn load(&self) -> Result<Zeroizing<Vec<u8>>> {
        let mut record = self.record()?.ok_or("尚未保存图案")?;
        Ok(Zeroizing::new(std::mem::take(&mut record.pattern)))
    }

    pub(super) fn save(&self, pattern: &[u8]) -> Result<()> {
        if !valid_pattern(pattern) {
            return Err("图案格式无效");
        }
        let record = Record { version: 2, binding: self.binding.clone(), pattern: pattern.to_vec() };
        crate::local_preferences::write(&self.root, &self.filename, &record).map_err(|_| "无法保存图案")
    }

    pub(super) fn forget(&self) -> Result<()> {
        remove(&self.root.join(&self.filename))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ring::rand::{SecureRandom, SystemRandom};
    use std::os::unix::fs::PermissionsExt;

    fn fixture() -> Vault {
        let mut nonce = [0; 16];
        SystemRandom::new().fill(&mut nonce).unwrap();
        Vault {
            root: std::env::temp_dir().join(format!("flowhub-pattern-qa-{nonce:02x?}")),
            filename: "pattern.json".into(),
            binding: "fixture-one".into(),
        }
    }

    #[test]
    fn local_pattern_persists_without_passphrase_and_can_be_forgotten() {
        let vault = fixture();
        let pattern = [1, 4, 7, 8];
        assert_eq!(vault.state(), "empty");
        assert!(vault.save(&[0, 0, 1, 2]).is_err());
        vault.save(&pattern).unwrap();
        let path = vault.root.join(&vault.filename);
        assert_eq!(fs::metadata(&path).unwrap().permissions().mode() & 0o777, 0o600);
        let mut reopened = Vault { root: vault.root.clone(), filename: vault.filename.clone(), binding: vault.binding.clone() };
        drop(vault);
        assert_eq!(reopened.state(), "ready");
        assert_eq!(&*reopened.load().unwrap(), &pattern);
        let binding = std::mem::replace(&mut reopened.binding, "fixture-two".into());
        assert!(reopened.load().is_err());
        reopened.binding = binding;

        fs::set_permissions(&path, fs::Permissions::from_mode(0o644)).unwrap();
        assert!(reopened.load().is_err());
        fs::set_permissions(&path, fs::Permissions::from_mode(0o600)).unwrap();
        fs::rename(&path, path.with_extension("target")).unwrap();
        std::os::unix::fs::symlink(path.with_extension("target"), &path).unwrap();
        assert!(reopened.load().is_err());
        reopened.forget().unwrap();
        assert_eq!(reopened.state(), "empty");
        assert!(!path.exists());
        fs::remove_dir_all(reopened.root).unwrap();
    }

}

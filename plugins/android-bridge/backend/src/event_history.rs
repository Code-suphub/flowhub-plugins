use crate::{local_preferences, Event};
use std::{collections::VecDeque, path::PathBuf};

const FILE: &str = "connection-events.json";
const MAX_EVENTS: usize = 60;
const MAX_FILE: u64 = 256 * 1024;

#[derive(Default)]
pub struct Store {
    root: Option<PathBuf>,
    entries: VecDeque<Event>,
    loaded: bool,
    dirty: bool,
    pub error: Option<&'static str>,
}

impl Store {
    pub fn open(root: Option<PathBuf>) -> Self {
        let mut store = Self {
            root,
            ..Self::default()
        };
        store.sync();
        store
    }

    pub fn entries(&self) -> &VecDeque<Event> {
        &self.entries
    }

    pub fn record(&mut self, event: Event) {
        self.entries.push_front(event);
        self.entries.truncate(MAX_EVENTS);
        self.dirty = true;
    }

    pub fn sync(&mut self) {
        let Some(root) = &self.root else { return };
        if !self.loaded {
            match local_preferences::read::<VecDeque<Event>>(root, FILE, MAX_FILE) {
                Ok(previous) => {
                    let remaining = MAX_EVENTS - self.entries.len();
                    self.entries.extend(
                        previous
                            .unwrap_or_default()
                            .into_iter()
                            .filter(|event| event.category == "adb")
                            .take(remaining),
                    );
                    self.loaded = true;
                }
                Err(_) => {
                    self.error = Some("无法读取已保存的连接事件，新的记录暂存在内存中");
                    return;
                }
            }
        }
        if self.dirty && local_preferences::write(root, FILE, &self.entries).is_err() {
            self.error = Some("无法保存连接事件，将在下次扫描时重试");
            return;
        }
        self.dirty = false;
        self.error = None;
    }
}

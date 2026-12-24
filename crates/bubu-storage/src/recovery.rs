use std::fs::{self, File};
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::write_atomic;

const LOCK: &str = "lock";
const DOCUMENT: &str = "document.docx";
const META: &str = "meta.json";

/// Where a recovered document came from.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Meta {
    pub name: String,
    pub path: Option<PathBuf>,
    /// Name of the .doc file it was made from, which it must not be saved to.
    #[serde(default)]
    pub old_name: Option<String>,
    /// Milliseconds since the Unix epoch.
    pub saved_at: u64,
}

/// A document left behind by an app instance that did not close normally.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Orphan {
    pub id: String,
    pub meta: Meta,
}

/// Autosaved copies, kept away from the user's own files.
///
/// Each running app owns one folder and holds a lock in it. A folder whose lock is free
/// belongs to an instance that crashed.
pub struct Recovery {
    root: PathBuf,
    current: Mutex<Option<Owned>>,
}

struct Owned {
    folder: PathBuf,
    /// Released when dropped, including when the process dies.
    _lock: File,
}

impl Recovery {
    pub fn new(root: PathBuf) -> Self {
        Recovery {
            root,
            current: Mutex::new(None),
        }
    }

    fn current(&self) -> MutexGuard<'_, Option<Owned>> {
        self.current.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Stores the current document, replacing the previous copy.
    pub fn save(&self, document: &[u8], meta: &Meta) -> io::Result<()> {
        let mut current = self.current();
        if current.is_none() {
            *current = Some(self.create()?);
        }
        let folder = &current.as_ref().expect("created above").folder;
        write_atomic(&folder.join(DOCUMENT), document)?;
        write_atomic(&folder.join(META), &serde_json::to_vec(meta)?)
    }

    /// Removes this instance's copy, once the document is saved or given up.
    pub fn clear(&self) -> io::Result<()> {
        match self.current().take() {
            Some(owned) => {
                let folder = owned.folder.clone();
                // Windows cannot delete a file that is still open.
                drop(owned);
                fs::remove_dir_all(folder)
            }
            None => Ok(()),
        }
    }

    /// Documents from crashed instances, newest first.
    pub fn orphans(&self) -> Vec<Orphan> {
        let Ok(entries) = fs::read_dir(&self.root) else {
            return vec![];
        };
        let mut found: Vec<Orphan> = entries
            .flatten()
            .filter(|e| is_unlocked(&e.path()))
            .filter_map(|e| {
                let meta = fs::read(e.path().join(META)).ok()?;
                Some(Orphan {
                    id: e.file_name().into_string().ok()?,
                    meta: serde_json::from_slice(&meta).ok()?,
                })
            })
            .collect();
        found.sort_by_key(|o| std::cmp::Reverse(o.meta.saved_at));
        found
    }

    pub fn read_orphan(&self, id: &str) -> io::Result<(Vec<u8>, Meta)> {
        let orphan = self.find(id)?;
        let bytes = fs::read(self.root.join(&orphan.id).join(DOCUMENT))?;
        Ok((bytes, orphan.meta))
    }

    pub fn remove_orphan(&self, id: &str) -> io::Result<()> {
        let orphan = self.find(id)?;
        fs::remove_dir_all(self.root.join(orphan.id))
    }

    /// Only ids found on disk are accepted, so an id can never point outside the root.
    fn find(&self, id: &str) -> io::Result<Orphan> {
        self.orphans()
            .into_iter()
            .find(|o| o.id == id)
            .ok_or_else(|| io::Error::from(io::ErrorKind::NotFound))
    }

    fn create(&self) -> io::Result<Owned> {
        let folder = self
            .root
            .join(format!("{}-{}", now_millis(), std::process::id()));
        fs::create_dir_all(&folder)?;
        let lock = File::create(folder.join(LOCK))?;
        lock.try_lock()?;
        Ok(Owned {
            folder,
            _lock: lock,
        })
    }
}

fn is_unlocked(folder: &Path) -> bool {
    File::open(folder.join(LOCK)).is_ok_and(|f| f.try_lock().is_ok())
}

fn now_millis() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn meta(saved_at: u64) -> Meta {
        Meta {
            name: "Hợp đồng".into(),
            path: None,
            old_name: None,
            saved_at,
        }
    }

    #[test]
    fn finds_documents_only_after_the_owner_is_gone() {
        let dir = tempfile::tempdir().unwrap();
        let running = Recovery::new(dir.path().into());
        running.save(b"old", &meta(1)).unwrap();
        running.save(b"new", &meta(2)).unwrap();
        let next = Recovery::new(dir.path().into());
        assert!(next.orphans().is_empty());

        drop(running);
        let orphans = next.orphans();
        assert_eq!(orphans.len(), 1);
        let (bytes, found) = next.read_orphan(&orphans[0].id).unwrap();
        assert_eq!((bytes.as_slice(), found), (&b"new"[..], meta(2)));

        next.remove_orphan(&orphans[0].id).unwrap();
        assert!(next.orphans().is_empty());
    }

    #[test]
    fn clear_removes_the_copy() {
        let dir = tempfile::tempdir().unwrap();
        let recovery = Recovery::new(dir.path().into());
        recovery.save(b"x", &meta(1)).unwrap();
        recovery.clear().unwrap();
        recovery.clear().unwrap();
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
    }

    #[test]
    fn rejects_ids_outside_the_folder() {
        let dir = tempfile::tempdir().unwrap();
        let recovery = Recovery::new(dir.path().join("recovery"));
        assert!(recovery.remove_orphan("../").is_err());
        assert!(dir.path().exists());
    }
}

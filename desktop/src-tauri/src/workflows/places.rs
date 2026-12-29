//! Where the agents of a run work. One at a time changes the files in the folder of the run. Agents that change files
//! at the same time get a Git worktree of their own, whose commits are merged before the next step. The other folders of
//! a workspace have no worktrees, so with them those agents work one after another.

use crate::worktrees::{self, Worktree, git, git_line};
use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use tokio::sync::{Mutex, OwnedMutexGuard};

use super::engine::Answer;

/// A worktree of a step that is not merged yet; kept with the run.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Place {
    /// The root of the worktree.
    pub worktree: PathBuf,
    /// There once the agent is done, so that only the merge is left.
    #[serde(default)]
    pub answer: Option<Answer>,
}

pub struct Places {
    /// Of the run: the workspace, or a worktree made for the run.
    folder: PathBuf,
    /// Whether nobody but the run works in `folder`.
    is_own: bool,
    /// Where worktrees are created.
    base: PathBuf,
    /// Held by whoever changes files in `folder`.
    main: Arc<Mutex<()>>,
    /// Whether a worktree would have all that is in `folder`: a repository without open changes. As it was when `main`
    /// was taken.
    can_split: AtomicBool,
    /// Held until `can_split` is known, so that steps that begin together do not ask for it too early.
    entering: Mutex<()>,
}

/// Where one agent works.
pub enum Desk {
    /// Nothing is written there.
    Reads(PathBuf),
    Main {
        folder: PathBuf,
        _guard: OwnedMutexGuard<()>,
    },
    Own(Box<Worktree>),
}

impl Desk {
    pub fn folder(&self) -> &Path {
        match self {
            Self::Reads(folder) | Self::Main { folder, .. } => folder,
            Self::Own(worktree) => &worktree.folder,
        }
    }

    pub fn worktree(&self) -> Option<&Path> {
        match self {
            Self::Own(worktree) => Some(&worktree.path),
            _ => None,
        }
    }
}

/// Waits for git off the threads that serve the window.
async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T> + Send + 'static,
) -> Result<T> {
    tokio::task::spawn_blocking(work)
        .await
        .context("the work was interrupted")?
}

fn is_clean(folder: &Path) -> bool {
    git(folder, &["status", "--porcelain"]).is_ok_and(|changes| changes.trim().is_empty())
        && git_line(folder, &["rev-parse", "--verify", "--quiet", "HEAD"]).is_ok()
}

/// Commits what the agent has not committed itself.
fn commit_all(folder: &Path, title: &str) -> Result<()> {
    git(folder, &["add", "--all"])?;
    if git(folder, &["diff", "--cached", "--quiet"]).is_err() {
        git(folder, &["commit", "--quiet", "-m", title])?;
    }
    Ok(())
}

impl Places {
    pub fn new(folder: PathBuf, is_own: bool, base: PathBuf) -> Self {
        let main = Arc::default();
        Self {
            folder,
            is_own,
            base,
            main,
            can_split: AtomicBool::new(false),
            entering: Mutex::default(),
        }
    }

    /// `known`: the worktree in which the step has begun before. `shares`: the agent also changes files in other folders,
    /// of which there are no copies, so it waits for the others instead of getting a worktree.
    pub async fn enter(
        &self,
        title: &str,
        writes: bool,
        shares: bool,
        known: Option<&Path>,
    ) -> Result<Desk> {
        if !writes {
            return Ok(Desk::Reads(self.folder.clone()));
        }
        if let Some(path) = known {
            let (base, folder, path) = (self.base.clone(), self.folder.clone(), path.to_path_buf());
            // Somebody may have removed it by hand.
            if let Ok(worktree) = blocking(move || worktrees::find(&base, &folder, &path)).await {
                return Ok(Desk::Own(Box::new(worktree)));
            }
        }
        let entering = self.entering.lock().await;
        let guard = match Arc::clone(&self.main).try_lock_owned() {
            Ok(guard) => guard,
            Err(_) if !shares && self.can_split.load(Ordering::SeqCst) => {
                let (base, folder, title) =
                    (self.base.clone(), self.folder.clone(), title.to_owned());
                let worktree =
                    blocking(move || worktrees::create(&base, &folder, &title, "")).await?;
                return Ok(Desk::Own(Box::new(worktree)));
            }
            Err(_) => {
                drop(entering);
                Arc::clone(&self.main).lock_owned().await
            }
        };
        let folder = self.folder.clone();
        let clean = blocking(move || Ok(is_clean(&folder))).await?;
        self.can_split.store(clean, Ordering::SeqCst);
        Ok(Desk::Main {
            folder: self.folder.clone(),
            _guard: guard,
        })
    }

    /// Brings the work together with that of the others. After an error the worktree is still there.
    pub async fn leave(&self, desk: Desk, title: &str) -> Result<()> {
        let title = title.to_owned();
        match desk {
            Desk::Reads(_) => Ok(()),
            Desk::Main { folder, _guard } => {
                // Changes in the user's own folder are theirs to commit.
                if self.is_own {
                    blocking(move || commit_all(&folder, &title)).await?;
                }
                Ok(())
            }
            Desk::Own(worktree) => {
                let _guard = self.main.lock().await;
                let folder = self.folder.clone();
                blocking(move || {
                    commit_all(&worktree.path, &title)?;
                    worktrees::merge(&folder, &worktree)?;
                    // The commits are merged; a worktree that stays does no harm.
                    let _ = worktrees::remove_merged(&folder, &worktree);
                    Ok(())
                })
                .await
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::time::Duration;
    use tokio::time::timeout;

    fn repository() -> tempfile::TempDir {
        let home = tempfile::tempdir().unwrap();
        let folder = home.path().join("app");
        fs::create_dir(&folder).unwrap();
        for args in [
            &["init", "--quiet", "-b", "main"][..],
            &["config", "user.name", "Test"],
            &["config", "user.email", "test@example.com"],
            &["config", "commit.gpgsign", "false"],
        ] {
            git(&folder, args).unwrap();
        }
        fs::write(folder.join("a.txt"), "one\n").unwrap();
        commit_all(&folder, "Begin").unwrap();
        home
    }

    fn places(home: &tempfile::TempDir) -> Places {
        Places::new(
            home.path().join("app"),
            false,
            home.path().join("worktrees"),
        )
    }

    fn read(places: &Places, file: &str) -> String {
        fs::read_to_string(places.folder.join(file))
            .unwrap_or_default()
            .replace('\r', "")
    }

    #[tokio::test]
    async fn the_second_writer_gets_a_worktree_that_is_merged() {
        let home = repository();
        let places = places(&home);
        let first = places.enter("First", true, false, None).await.unwrap();
        assert_eq!(
            (first.folder(), first.worktree()),
            (places.folder.as_path(), None)
        );
        let reader = places.enter("Reader", false, false, None).await.unwrap();
        assert_eq!(reader.folder(), places.folder);

        let second = places.enter("Second", true, false, None).await.unwrap();
        let path = second.worktree().unwrap().to_path_buf();
        fs::write(second.folder().join("b.txt"), "two\n").unwrap();
        // Another start goes on in the same one.
        let again = places.enter("Second", true, false, Some(&path)).await.unwrap();
        assert_eq!(again.worktree(), Some(path.as_path()));

        places.leave(first, "First").await.unwrap();
        places.leave(second, "Second").await.unwrap();
        assert_eq!(read(&places, "b.txt"), "two\n");
        assert!(!path.exists());
        assert!(
            git_line(&places.folder, &["log", "--format=%s"])
                .unwrap()
                .contains("Second")
        );
    }

    #[tokio::test]
    async fn writers_that_begin_together_do_not_wait() {
        let home = repository();
        let places = places(&home);
        let both = async {
            tokio::try_join!(
                places.enter("First", true, false, None),
                places.enter("Second", true, false, None)
            )
        };
        let (first, second) = timeout(Duration::from_secs(20), both)
            .await
            .unwrap()
            .unwrap();
        assert!(first.worktree().is_none() && second.worktree().is_some());
    }

    #[tokio::test]
    async fn writers_in_other_folders_wait_for_each_other() {
        let home = repository();
        let places = places(&home);
        let first = places.enter("First", true, true, None).await.unwrap();
        let second = places.enter("Second", true, true, None);
        assert!(timeout(Duration::from_millis(500), second).await.is_err());
        // One that only reads does not.
        let reader = places.enter("Reader", false, true, None).await.unwrap();
        assert_eq!(reader.folder(), places.folder);
        places.leave(first, "First").await.unwrap();
        let second = places.enter("Second", true, true, None).await.unwrap();
        assert!(second.worktree().is_none());
    }

    #[tokio::test]
    async fn a_conflict_keeps_the_worktree() {
        let home = repository();
        let places = places(&home);
        let first = places.enter("First", true, false, None).await.unwrap();
        let second = places.enter("Second", true, false, None).await.unwrap();
        fs::write(second.folder().join("a.txt"), "second\n").unwrap();
        fs::write(places.folder.join("a.txt"), "first\n").unwrap();
        commit_all(&places.folder, "First").unwrap();
        let path = second.worktree().unwrap().to_path_buf();
        places.leave(first, "First").await.unwrap();
        let error = places.leave(second, "Second").await.unwrap_err();
        assert!(error.to_string().contains("a.txt"), "{error}");
        assert_eq!(read(&places, "a.txt"), "first\n");

        // Somebody brings both together, then only the merge is left.
        git(&path, &["merge", "-X", "ours", "--no-edit", "main"]).unwrap();
        let second = places.enter("Second", true, false, Some(&path)).await.unwrap();
        places.leave(second, "Second").await.unwrap();
        assert_eq!(read(&places, "a.txt"), "second\n");
    }

    #[tokio::test]
    async fn writers_wait_where_a_worktree_would_lack_something() {
        let home = repository();
        let places = places(&home);
        fs::write(places.folder.join("open.txt"), "not committed").unwrap();
        let first = places.enter("First", true, false, None).await.unwrap();
        let wait = Duration::from_millis(200);
        assert!(
            timeout(wait, places.enter("Second", true, false, None))
                .await
                .is_err()
        );
        places.leave(first, "First").await.unwrap();
        assert!(
            places
                .enter("Second", true, false, None)
                .await
                .unwrap()
                .worktree()
                .is_none()
        );
        // It is the user's folder: nobody has committed their file.
        assert!(!is_clean(&places.folder));
    }
}

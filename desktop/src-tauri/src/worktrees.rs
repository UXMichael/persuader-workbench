//! Tasks that work in a Git worktree of their own, so that several agents can
//! change the same project at the same time. What a worktree is and how it is
//! removed without losing anything is in `worktrees.rs` of the crate `persuader-runs`
//! of persuader-server; here are the commands of the window.

use crate::agent::AgentState;
use crate::terminal::Terminals;
use anyhow::{Context, Result};
use persuader_runs::Runs;
pub use persuader_runs::worktrees::Worktree;
use persuader_runs::worktrees::{State, create, find, git_line, list, merge, remove, state};
use serde::Serialize;
use std::path::{Path, PathBuf};

/// The worktrees of a project.
#[derive(Debug, Serialize)]
pub struct Overview {
    /// Why it can have none.
    problem: Option<String>,
    worktrees: Vec<Worktree>,
}

pub fn base() -> Result<PathBuf> {
    let state = persuader_config::state_dir().context("could not find the home directory")?;
    Ok(state.join("worktrees"))
}

/// Runs `work`, which waits for git, off the threads that serve the window.
async fn run<T: Send + 'static>(
    project: PathBuf,
    work: impl FnOnce(&Path, &Path) -> Result<T> + Send + 'static,
) -> Result<T, String> {
    tokio::task::spawn_blocking(move || {
        crate::config::ensure_project(&project)?;
        work(&base()?, &project)
    })
    .await
    .map_err(|error| error.to_string())?
    .map_err(|error| format!("{error:#}"))
}

/// The worktree of a Kanban board: the one at `path`, or a new one with this title.
pub fn for_board(project: &Path, path: Option<&str>, title: &str) -> Result<Worktree> {
    let base = base()?;
    if let Some(path) = path
        && let Ok(worktree) = find(&base, project, Path::new(path))
    {
        return Ok(worktree);
    }
    create(&base, project, title, "")
}

#[tauri::command]
pub async fn list_worktrees(project: PathBuf) -> Result<Overview, String> {
    run(project, |base, project| {
        let inside = git_line(project, &["rev-parse", "--is-inside-work-tree"]);
        Ok(match inside.and_then(|_| list(base, project)) {
            Ok(worktrees) => Overview {
                problem: None,
                worktrees,
            },
            Err(error) => Overview {
                problem: Some(format!("{error:#}")),
                worktrees: Vec::new(),
            },
        })
    })
    .await
}

#[tauri::command]
pub async fn create_worktree(
    project: PathBuf,
    title: String,
    description: String,
) -> Result<Worktree, String> {
    run(project, move |base, project| {
        create(base, project, &title, &description)
    })
    .await
}

#[tauri::command]
pub async fn worktree_state(project: PathBuf, path: PathBuf) -> Result<State, String> {
    run(project, move |base, project| {
        state(project, &find(base, project, &path)?)
    })
    .await
}

/// Needs the token of the state the user agreed to lose.
#[tauri::command]
pub async fn remove_worktree(
    agents: tauri::State<'_, AgentState>,
    runs: tauri::State<'_, Runs>,
    terminals: tauri::State<'_, Terminals>,
    project: PathBuf,
    path: PathBuf,
    token: String,
) -> Result<Option<String>, String> {
    if runs.needs(&path) {
        return Err("a workflow still needs the worktree; end its run first".to_string());
    }
    if agents.works_in(&path).await {
        return Err("an agent still works in the worktree; stop it first".to_string());
    }
    if terminals.works_in(&path) {
        return Err("a terminal is still open in the worktree; close it first".to_string());
    }
    run(project, move |base, project| {
        remove(project, &find(base, project, &path)?, &token)
    })
    .await
}

#[tauri::command]
pub async fn merge_worktree(project: PathBuf, path: PathBuf) -> Result<usize, String> {
    run(project, move |base, project| {
        merge(project, &find(base, project, &path)?)
    })
    .await
}

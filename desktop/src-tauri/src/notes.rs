//! The memory of the agents: the notes of a workspace and those for all of them, which the user can see, change and
//! delete here. They are files, so no agent has to run for it, and a running one knows the change with its next answer.

use anyhow::Result;
use persuader_adk::memory::{Memory, Note, NoteText, Scope};
use serde::Serialize;
use std::path::PathBuf;

#[derive(Debug, Serialize)]
pub struct Notes {
    notes: Vec<Note>,
    /// Whether the agents use them (`memory` in the config).
    enabled: bool,
}

/// Runs `work` off the threads that serve the window.
async fn with<T: Send + 'static>(
    project: PathBuf,
    work: impl FnOnce(&Memory) -> Result<T> + Send + 'static,
) -> Result<T, String> {
    tokio::task::spawn_blocking(move || {
        crate::config::ensure_project(&project)?;
        work(&Memory::of_user(&project)?)
    })
    .await
    .map_err(|error| error.to_string())?
    .map_err(|error| format!("{error:#}"))
}

fn is_enabled(project: &std::path::Path) -> bool {
    let root = crate::config::git_root(project);
    let layers = persuader_config::load_layers(project, root, None).unwrap_or_default();
    persuader_config::merge_layers(&layers)["memory"] != false
}

#[tauri::command]
pub async fn list_notes(project: PathBuf) -> Result<Notes, String> {
    let folder = project.clone();
    with(project, move |memory| {
        Ok(Notes {
            notes: memory.notes(),
            enabled: is_enabled(&folder),
        })
    })
    .await
}

#[tauri::command]
pub async fn search_notes(project: PathBuf, query: String) -> Result<Vec<Note>, String> {
    with(project, move |memory| Ok(memory.search(&query))).await
}

#[tauri::command]
pub async fn read_note(project: PathBuf, scope: Scope, name: String) -> Result<NoteText, String> {
    with(project, move |memory| memory.read(Some(scope), &name)).await
}

/// Changes the note `name`; without a name it writes a new one and never replaces one.
#[tauri::command]
pub async fn write_note(
    project: PathBuf,
    scope: Scope,
    name: Option<String>,
    description: String,
    text: String,
) -> Result<String, String> {
    with(project, move |memory| match &name {
        Some(name) => memory.write(scope, Some(name), &description, &text),
        None => memory.add(scope, &description, &text),
    })
    .await
}

#[tauri::command]
pub async fn delete_note(project: PathBuf, scope: Scope, name: String) -> Result<(), String> {
    with(project, move |memory| memory.delete(scope, &name)).await
}

/// Deletes all notes of `scope`. `names` are those the user has seen: one that an agent has written meanwhile stops it.
#[tauri::command]
pub async fn clear_notes(
    project: PathBuf,
    scope: Scope,
    names: Vec<String>,
) -> Result<(), String> {
    with(project, move |memory| memory.clear(scope, &names)).await
}

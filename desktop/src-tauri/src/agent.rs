//! The agents of the tasks: a `persuader --acp` for each one, see the crate `persuader-agent` of persuader-server.

use crate::terminal::Terminals;
use persuader_agent::{
    Agent, AgentError, AgentEvent, AgentInfo, ClientInfo, PROFILE_OPTION, Slot, command, program,
};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use tauri::ipc::Channel;

/// How the app introduces itself to the agents.
pub const CLIENT: ClientInfo = ClientInfo {
    name: "persuader-desktop",
    version: env!("CARGO_PKG_VERSION"),
};

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The agents of all tasks, by the id the page gave the task. They do not wait
/// for each other.
#[derive(Default)]
pub struct AgentState(Mutex<HashMap<String, Arc<Slot>>>);

impl AgentState {
    fn slot(&self, task: &str) -> Arc<Slot> {
        Arc::clone(
            lock(&self.0)
                .entry(task.to_string())
                .or_insert_with(|| Arc::new(Slot::new(CLIENT))),
        )
    }

    async fn running(&self, task: &str) -> Result<Arc<Agent>, String> {
        let slot = lock(&self.0).get(task).cloned();
        slot.ok_or("the agent is not running")?.running().await
    }

    async fn stop(&self, task: &str) {
        let slot = lock(&self.0).get(task).cloned();
        if let Some(slot) = slot {
            slot.stop().await;
        }
    }

    async fn stop_all(&self) {
        let slots: Vec<_> = lock(&self.0).values().cloned().collect();
        let stopping: Vec<_> = slots
            .into_iter()
            .map(|slot| tokio::spawn(async move { slot.stop().await }))
            .collect();
        for stopped in stopping {
            let _ = stopped.await;
        }
    }

    /// Whether an agent runs in `folder` or below it.
    pub async fn works_in(&self, folder: &Path) -> bool {
        let slots: Vec<_> = lock(&self.0).values().cloned().collect();
        for slot in slots {
            if slot.works_in(folder).await {
                return true;
            }
        }
        false
    }
}

/// `project` is the folder it works in: that of the `workspace`, or a worktree of it. The other folders of the
/// workspace come from the settings, not from the window.
#[tauri::command]
pub async fn start_agent(
    state: tauri::State<'_, AgentState>,
    task: String,
    project: PathBuf,
    workspace: PathBuf,
    session: Option<String>,
    board: Option<String>,
    on_event: Channel<AgentEvent>,
) -> Result<AgentInfo, AgentError> {
    crate::config::ensure_project(&project)
        .map_err(|error| AgentError::new(format!("{error:#}")))?;
    let folders = crate::settings::workspace_folders(&workspace).map_err(AgentError::new)?;
    let command = command(&program(), &project, board.as_deref());
    // A channel, unlike events, belongs to this agent alone.
    let on_event = Arc::new(move |event| {
        let _ = on_event.send(event);
    });
    state
        .slot(&task)
        .start(command, &project, &folders, session.as_deref(), on_event)
        .await
}

#[tauri::command]
pub async fn stop_agent(state: tauri::State<'_, AgentState>, task: String) -> Result<(), ()> {
    state.stop(&task).await;
    Ok(())
}

/// For a page that was loaded again and knows nothing of the agents and
/// terminals before.
#[tauri::command]
pub async fn stop_agents(
    state: tauri::State<'_, AgentState>,
    terminals: tauri::State<'_, Terminals>,
) -> Result<(), ()> {
    terminals.close_all();
    state.stop_all().await;
    Ok(())
}

#[tauri::command]
pub async fn send_prompt(
    state: tauri::State<'_, AgentState>,
    task: String,
    text: String,
) -> Result<(), String> {
    state.running(&task).await?.prompt(&text)
}

#[tauri::command]
pub async fn cancel_prompt(
    state: tauri::State<'_, AgentState>,
    task: String,
) -> Result<(), String> {
    state.running(&task).await?.cancel();
    Ok(())
}

/// Passes on the user's decision; `option` is one of the offered option ids or
/// `None` to reject.
#[tauri::command]
pub async fn answer_permission(
    state: tauri::State<'_, AgentState>,
    task: String,
    id: u64,
    option: Option<String>,
) -> Result<(), String> {
    let agent = state.running(&task).await?;
    agent.answer(id, option.as_deref())
}

#[tauri::command]
pub async fn set_mode(
    state: tauri::State<'_, AgentState>,
    task: String,
    mode: String,
) -> Result<(), String> {
    state.running(&task).await?.set_mode(&mode).await
}

/// Changes the model for the open chat only.
#[tauri::command]
pub async fn set_model(
    state: tauri::State<'_, AgentState>,
    task: String,
    model: String,
) -> Result<String, String> {
    state.running(&task).await?.set_model(&model).await
}

/// Chooses the agent profile of the open chat and returns its config options.
#[tauri::command]
pub async fn set_profile(
    state: tauri::State<'_, AgentState>,
    task: String,
    profile: String,
) -> Result<Value, String> {
    let agent = state.running(&task).await?;
    agent.set_option(PROFILE_OPTION, &profile).await
}

/// The files in the chat.
#[tauri::command]
pub async fn chat_files(
    state: tauri::State<'_, AgentState>,
    task: String,
) -> Result<Value, String> {
    let result = state
        .running(&task)
        .await?
        .extension("files/list", json!({}))
        .await?;
    Ok(result["files"].clone())
}

/// Adds files to the chat, or changes whether the model may edit them;
/// returns the files then in the chat.
#[tauri::command]
pub async fn add_files(
    state: tauri::State<'_, AgentState>,
    task: String,
    paths: Vec<String>,
    read_only: bool,
) -> Result<Value, String> {
    let params = json!({"paths": paths, "readOnly": read_only});
    let result = state
        .running(&task)
        .await?
        .extension("files/add", params)
        .await?;
    Ok(result["files"].clone())
}

/// Takes files out of the chat; returns the files left in it.
#[tauri::command]
pub async fn drop_files(
    state: tauri::State<'_, AgentState>,
    task: String,
    paths: Vec<String>,
) -> Result<Value, String> {
    let params = json!({"paths": paths});
    let result = state
        .running(&task)
        .await?
        .extension("files/drop", params)
        .await?;
    Ok(result["files"].clone())
}

/// The paths of the project's files.
#[tauri::command]
pub async fn project_files(
    state: tauri::State<'_, AgentState>,
    task: String,
) -> Result<Value, String> {
    let result = state
        .running(&task)
        .await?
        .extension("files/project", json!({}))
        .await?;
    Ok(result["paths"].clone())
}

/// The latest change of the session that can be undone, or null.
#[tauri::command]
pub async fn last_change(
    state: tauri::State<'_, AgentState>,
    task: String,
) -> Result<Value, String> {
    let agent = state.running(&task).await?;
    let result = agent.extension("undo/next", json!({})).await?;
    Ok(result["change"].clone())
}

/// Takes back the change with this id; returns the one before it, or null.
#[tauri::command]
pub async fn undo_change(
    state: tauri::State<'_, AgentState>,
    task: String,
    id: u64,
) -> Result<Value, String> {
    let agent = state.running(&task).await?;
    let result = agent.extension("undo/run", json!({"id": id})).await?;
    Ok(result["change"].clone())
}

/// The stored sessions of the project, the latest first.
#[tauri::command]
pub async fn list_sessions(
    state: tauri::State<'_, AgentState>,
    task: String,
    project: String,
) -> Result<Value, String> {
    let agent = state.running(&task).await?;
    let result = agent.call("session/list", json!({"cwd": project})).await?;
    Ok(result["sessions"].clone())
}

#[tauri::command]
pub async fn delete_session(
    state: tauri::State<'_, AgentState>,
    task: String,
    session: String,
) -> Result<(), String> {
    let agent = state.running(&task).await?;
    let params = json!({"sessionId": session});
    agent.call("session/delete", params).await.map(|_| ())
}

/// What the page may call through [`knowledge`].
const KNOWLEDGE: [&str; 10] = [
    "memory/list",
    "memory/search",
    "memory/read",
    "memory/write",
    "memory/delete",
    "docs/list",
    "docs/search",
    "docs/add",
    "docs/delete",
    "team/get",
];

/// Manages memory notes and documents and reads what the agents of the team know;
/// see `core/src/acp/knowledge.rs` and `core/src/team/overview.rs`.
#[tauri::command]
pub async fn knowledge(
    state: tauri::State<'_, AgentState>,
    task: String,
    method: String,
    params: Value,
) -> Result<Value, String> {
    if !KNOWLEDGE.contains(&method.as_str()) || !params.is_object() {
        return Err(format!("`{method}` cannot be called"));
    }
    let agent = state.running(&task).await?;
    agent.extension(&method, params).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use persuader_agent::fake;
    use std::time::Duration;
    use tokio::process::Command;
    use tokio::sync::mpsc;
    use tokio::time::timeout;

    /// Not a test: the agent process of the test below.
    #[test]
    fn fake_agent() {
        fake::run();
    }

    fn fake(behavior: &str) -> Command {
        fake::command("agent::tests::fake_agent", behavior)
    }

    type Events = mpsc::UnboundedReceiver<AgentEvent>;

    async fn start(slot: &Slot, command: Command) -> (Result<AgentInfo, AgentError>, Events) {
        let (sender, events) = mpsc::unbounded_channel();
        let on_event = Arc::new(move |event| {
            let _ = sender.send(event);
        });
        let result = slot
            .start(command, Path::new("."), &[], None, on_event)
            .await;
        (result, events)
    }

    /// The next events up to one of type `last`, as the frontend gets them.
    async fn until(events: &mut Events, last: &str) -> Vec<Value> {
        let mut seen = Vec::new();
        loop {
            let event = timeout(Duration::from_secs(10), events.recv()).await;
            let event = event.expect("no further event").expect("the agent is gone");
            seen.push(serde_json::to_value(event).unwrap());
            if seen.last().unwrap()["type"] == last {
                return seen;
            }
        }
    }

    #[test]
    fn the_agent_in_core_knows_the_edit_format_of_the_app() {
        let command = command(Path::new("persuader"), Path::new("."), None);
        let envs: Vec<_> = command.as_std().get_envs().collect();
        let format = Some("tools".as_ref());
        assert_eq!(envs, [("PERSUADER_DEFAULT_EDIT_FORMAT".as_ref(), format)]);
        // Only a default: `PERSUADER_EDIT_FORMAT` would win over the project's config.
        let args = include_str!("../../../core/src/cli/args.rs");
        assert!(args.contains("env = \"PERSUADER_DEFAULT_EDIT_FORMAT\""));
    }

    #[tokio::test]
    async fn agents_of_different_tasks_run_at_the_same_time() {
        let state = AgentState::default();
        let (first, second) = (state.slot("a"), state.slot("b"));
        let ((a, mut a_events), (b, mut b_events)) =
            tokio::join!(start(&first, fake("ok")), start(&second, fake("ok")));
        a.unwrap();
        b.unwrap();
        state.running("a").await.unwrap().prompt("ask").unwrap();
        state.running("b").await.unwrap().prompt("wait").unwrap();
        let request = until(&mut a_events, "permission").await.pop().unwrap();
        // Only the agent that asked can be answered.
        let id = request["id"].as_u64().unwrap();
        let other = state.running("b").await.unwrap();
        assert!(other.answer(id, Some("allow_once")).is_err());
        assert!(state.works_in(Path::new(".")).await);
        assert!(!state.works_in(Path::new("elsewhere")).await);

        state.stop("a").await;
        assert!(state.running("a").await.is_err());
        other.cancel();
        let turn = until(&mut b_events, "turnEnded").await;
        assert_eq!(turn.last().unwrap()["stopReason"], "cancelled");
        state.stop_all().await;
        assert!(state.running("b").await.is_err());
        assert!(!state.works_in(Path::new(".")).await);
    }
}

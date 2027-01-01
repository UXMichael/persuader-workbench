//! The runs of workflows in the app: the commands of the window, and what the runs need of the app. How they run is in
//! the crate `persuader-runs` of persuader-server.
//!
//! A workflow comes from others: nothing of it runs before the user starts it, and its MCP servers only after the user
//! has allowed exactly their definition. What its agents do asks as in a chat, by the user's own rules.

use crate::{agent, servers, settings};
use anyhow::{Context, Result, ensure};
use persuader_agent::{ClientInfo, Launch};
use persuader_runs::engine::Boxed;
use persuader_runs::run::News;
use persuader_runs::trial::{Given, Trial, try_out};
use persuader_runs::{Prepared, Runs, Start, Surroundings, plan_of, tools};
use persuader_workflows::MAX_TEXT;
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use tauri::{State, Url, ipc::Channel};
use uuid::Uuid;

fn text(error: anyhow::Error) -> String {
    format!("{error:#}")
}

/// What the runs need of the app.
struct App;

impl Surroundings for App {
    fn client_info(&self) -> ClientInfo {
        agent::CLIENT
    }

    fn agent(&self, _: &Path) -> Launch {
        // The run keeps what was done, and each step begins anew.
        agent::options(false).into()
    }

    fn other_folders(&self, workspace: &Path) -> Result<Vec<PathBuf>, String> {
        settings::workspace_folders(workspace)
    }

    fn variable(&self, name: &str) -> Option<String> {
        std::env::var(name).ok()
    }

    fn connect(&self, server: &Url) -> Boxed<Result<tools::Send>> {
        let url = server.clone();
        Box::pin(async move {
            // Reading the keychain may wait for the user.
            let server = tokio::task::spawn_blocking(move || servers::known(&url)).await?;
            let server = Arc::new(server.map_err(anyhow::Error::msg)?);
            ensure!(
                server.token.is_some(),
                "you are not signed in to {}",
                server.url
            );
            Ok(tools::send_to(server))
        })
    }
}

/// For whatever runs workflows in this program.
pub fn surroundings() -> Arc<dyn Surroundings> {
    Arc::new(App)
}

/// The runs on this computer, before [`serve`].
pub fn runs() -> Runs {
    Runs::new(surroundings())
}

/// Takes up the runs of the last time, as long as the app runs.
pub async fn serve(runs: Runs) {
    match persuader_config::state_dir().context("could not find the home directory") {
        Ok(state) => runs.serve(&state).await,
        Err(error) => eprintln!("workflows cannot run: {error:#}"),
    }
}

#[tauri::command]
pub async fn prepare_run(
    runs: State<'_, Runs>,
    server: Url,
    workflow: Uuid,
) -> Result<Prepared, String> {
    runs.prepare(&server, workflow).await.map_err(text)
}

#[tauri::command]
pub async fn start_run(runs: State<'_, Runs>, start: Start) -> Result<Uuid, String> {
    runs.start(start).await.map_err(text)
}

/// Goes through a drawing with the answers of the user instead of agents; nothing starts and nothing is kept.
#[tauri::command]
pub async fn try_workflow(
    all: Value,
    workflow: Uuid,
    input: String,
    given: Vec<Given>,
) -> Result<Trial, String> {
    let plan = plan_of(all, workflow).map_err(text)?;
    try_out(plan, input, given).await.map_err(text)
}

/// There is one window, so the last one counts.
#[tauri::command]
pub fn watch_runs(runs: State<'_, Runs>, news: Channel<News>) {
    runs.watch(Box::new(move |change| _ = news.send(change)));
}

#[tauri::command]
pub async fn pause_run(runs: State<'_, Runs>, run: Uuid) -> Result<(), String> {
    runs.get(run)?.pause().await
}

#[tauri::command]
pub async fn resume_run(runs: State<'_, Runs>, run: Uuid) -> Result<(), String> {
    runs.get(run)?.resume()
}

#[tauri::command]
pub async fn cancel_run(runs: State<'_, Runs>, run: Uuid) -> Result<(), String> {
    runs.get(run)?.cancel().await
}

#[tauri::command]
pub async fn decide_run(
    runs: State<'_, Runs>,
    run: Uuid,
    step: String,
    round: u32,
    approved: bool,
    note: String,
) -> Result<(), String> {
    runs.get(run)?.decide(&step, round, approved, &note)
}

/// Answers a question of an agent that works at a step; without an option it is rejected.
#[tauri::command]
pub fn answer_run(
    runs: State<'_, Runs>,
    run: Uuid,
    step: String,
    round: u32,
    id: u64,
    option: Option<String>,
) -> Result<(), String> {
    runs.get(run)?.answer(&step, round, id, option.as_deref())
}

/// Passes on what the user has filled into a form of an agent that works at a step; `None` when they do not want to answer.
#[tauri::command]
pub fn fill_run(
    runs: State<'_, Runs>,
    run: Uuid,
    step: String,
    round: u32,
    id: u64,
    values: Option<serde_json::Value>,
) -> Result<(), String> {
    runs.get(run)?.fill(&step, round, id, values.as_ref())
}

/// Writes to the agent that works at a step; `now` interrupts it.
#[tauri::command]
pub fn write_run(
    runs: State<'_, Runs>,
    run: Uuid,
    step: String,
    round: u32,
    text: String,
    now: bool,
) -> Result<(), String> {
    let text = text.trim();
    if text.is_empty() || text.chars().count() > MAX_TEXT {
        return Err(format!("the message needs 1 to {MAX_TEXT} characters"));
    }
    runs.get(run)?.write(&step, round, text, now)
}

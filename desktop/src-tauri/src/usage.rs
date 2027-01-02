//! The command behind the page "Usage"; the log is summed up in `persuader-library` of persuader-server.

use anyhow::Context;
use persuader_library::usage::{self, Overview, Period};

/// The usage of the terminal and the app. `project` leaves out the others.
#[tauri::command]
pub async fn usage_overview(period: Period, project: Option<String>) -> Result<Overview, String> {
    tokio::task::spawn_blocking(move || {
        let state = persuader_config::state_dir().context("could not find the home directory")?;
        usage::overview(&state, period, project.as_deref())
    })
    .await
    .map_err(|error| error.to_string())?
    .map_err(|error: anyhow::Error| format!("{error:#}"))
}

//! The persuader-servers of the user: signing in through the browser and the requests of the page "Server".
//! `servers.json` with the tokens is shared with other persuader tools. The window never sees a token.

use anyhow::{Context, Result};
use persuader_client::{Answer, LiveConnections, Server, Servers, login, server_url};
use serde_json::Value;
use std::path::PathBuf;
use std::sync::{Mutex, PoisonError};
use tauri::{State, Url, ipc::Channel};
use tauri_plugin_opener::OpenerExt;
use tokio::sync::Notify;

/// Other tools change the file, too, so it is read anew for every change.
#[derive(Default)]
pub struct ServerState {
    writing: Mutex<()>,
    /// Ends a sign-in that waits for the browser.
    cancel: Notify,
}

impl ServerState {
    fn change(&self, change: impl FnOnce(&mut Servers)) -> Result<()> {
        let _writing = self.writing.lock().unwrap_or_else(PoisonError::into_inner);
        let path = servers_file()?;
        let mut servers = Servers::load(&path)?;
        change(&mut servers);
        servers.save(&path).map(drop)
    }
}

pub fn servers_file() -> Result<PathBuf> {
    let state = persuader_config::state_dir().context("could not find the home directory")?;
    Ok(state.join("servers.json"))
}

fn text(error: anyhow::Error) -> String {
    format!("{error:#}")
}

/// The addresses of the known servers and whether there is a token for them.
#[tauri::command(async)]
pub fn list_servers() -> Result<Vec<(Url, bool)>, String> {
    let servers = servers_file()
        .and_then(|path| Servers::load(&path))
        .map_err(text)?;
    Ok(servers
        .servers
        .into_iter()
        .map(|server| (server.url, server.token.is_some()))
        .collect())
}

/// Signs in through the browser and returns the complete address of the server.
#[tauri::command]
pub async fn connect_server(
    app: tauri::AppHandle,
    state: State<'_, ServerState>,
    url: String,
) -> Result<Url, String> {
    let url = server_url(&url).map_err(text)?;
    let open = |page: &Url| {
        app.opener()
            .open_url(page.as_str(), None::<&str>)
            .context("could not open the browser")
    };
    let server = tokio::select! {
        server = login(&url, "persuader workbench", open) => server.map_err(text)?,
        _ = state.cancel.notified() => return Err("cancelled".into()),
    };
    state.change(|servers| servers.set(server)).map_err(text)?;
    Ok(url)
}

#[tauri::command]
pub fn cancel_connect(state: State<'_, ServerState>) {
    // Only a sign-in that waits right now; the next one starts afresh.
    state.cancel.notify_waiters();
}

/// Forgets the server and its token.
#[tauri::command(async)]
pub fn forget_server(state: State<'_, ServerState>, url: Url) -> Result<(), String> {
    state.change(|servers| servers.remove(&url)).map_err(text)
}

/// Sends a request to a known server, with the token of the user.
#[tauri::command]
pub async fn request_server(
    url: Url,
    method: String,
    path: String,
    body: Option<Value>,
) -> Result<Answer, String> {
    persuader_client::request(&known(&url)?, &method, &path, body.as_ref())
        .await
        .map_err(text)
}

/// Keeps a connection on which a known server tells what has changed, until it ends or `close_live`. The window
/// gives it a new name.
#[tauri::command]
pub async fn open_live(
    connections: State<'_, LiveConnections>,
    url: Url,
    name: String,
    texts: Channel<String>,
) -> Result<(), String> {
    connections
        .run(&name, &known(&url)?, |text| texts.send(text).is_ok())
        .await
        .map_err(text)
}

#[tauri::command]
pub fn send_live(connections: State<'_, LiveConnections>, name: String, text: String) {
    connections.send(&name, text);
}

#[tauri::command]
pub fn close_live(connections: State<'_, LiveConnections>, name: String) {
    connections.close(&name);
}

pub fn known(url: &Url) -> Result<Server, String> {
    let servers = servers_file()
        .and_then(|path| Servers::load(&path))
        .map_err(text)?;
    servers
        .find(url)
        .cloned()
        .ok_or_else(|| format!("{url} is no known server"))
}

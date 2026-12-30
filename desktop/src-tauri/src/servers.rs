//! The persuader-servers of the user: signing in through the browser and the requests of the page "Server".
//! `servers.json` with the tokens is shared with other persuader tools. The window never sees a token.

use anyhow::{Context, Result};
use base64::{Engine, engine::general_purpose::STANDARD};
use persuader_client::{Answer, LiveConnections, Server, Servers, login, server_url};
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};
use std::time::Duration;
use tauri::{State, Url, ipc::Channel};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;
use tokio::sync::Notify;

/// How long a server that is removed may take to end the session.
const PATIENCE: Duration = Duration::from_secs(5);

/// Other tools change the file, too, so it is read anew for every change.
#[derive(Default)]
pub struct ServerState {
    writing: Mutex<()>,
    /// Ends a sign-in that waits for the browser.
    cancel: Notify,
}

impl ServerState {
    fn change(&self, change: impl FnOnce(&mut Servers)) -> Result<()> {
        self.write(|path| {
            let mut servers = Servers::load(path)?;
            change(&mut servers);
            servers.save(path)
        })
    }

    fn write(&self, write: impl FnOnce(&Path) -> Result<()>) -> Result<()> {
        let _writing = self.writing.lock().unwrap_or_else(PoisonError::into_inner);
        write(&servers_file()?)
    }
}

/// Removes the token of a server, which stays in the list.
fn drop_token(path: &Path, url: &Url) -> Result<()> {
    let mut servers = Servers::load(path)?;
    if servers.find(url).is_none() {
        return Ok(());
    }
    // Only a removed server loses its token in the keychain, and only when that is saved.
    servers.remove(url);
    servers.save(path)?;
    servers.set(Server::new(url.clone(), None, None));
    servers.save(path)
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

/// Forgets the token of a server whose session has ended.
#[tauri::command(async)]
pub fn forget_token(state: State<'_, ServerState>, url: Url) -> Result<(), String> {
    state.write(|path| drop_token(path, &url)).map_err(text)
}

/// Ends the session at the server and forgets the server with its token. One that does not answer is removed, too.
#[tauri::command]
pub async fn remove_server(state: State<'_, ServerState>, url: Url) -> Result<(), String> {
    let address = url.clone();
    // Reading the keychain may wait for the user.
    let server = tokio::task::spawn_blocking(move || known(&address))
        .await
        .map_err(|error| error.to_string())?;
    if let Ok(server) = server
        && server.token.is_some()
    {
        let end = persuader_client::request(&server, "DELETE", "/api/v1/session", None);
        let _ = tokio::time::timeout(PATIENCE, end).await;
    }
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

/// Lets the user choose where a file from the server goes. `content` is Base64; nothing opens the file.
#[tauri::command(async)]
pub fn save_file(app: tauri::AppHandle, name: String, content: String) -> Result<(), String> {
    let content = STANDARD
        .decode(content)
        .map_err(|error| error.to_string())?;
    save(&app, &name, &content).map(drop).map_err(text)
}

/// Returns whether the user has chosen a place. Waits for them, so never on the main thread.
pub fn save(app: &tauri::AppHandle, name: &str, content: &[u8]) -> Result<bool> {
    let Some(place) = app.dialog().file().set_file_name(name).blocking_save_file() else {
        return Ok(false);
    };
    let place = place.into_path()?;
    std::fs::write(&place, content)
        .with_context(|| format!("could not write {}", place.display()))?;
    Ok(true)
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

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn a_server_without_its_token_stays_in_the_list() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("servers.json");
        let url = Url::parse("https://signed-out.persuader.invalid/").unwrap();
        fs::write(
            &path,
            format!(r#"{{"servers":[{{"url":"{url}","token":"secret"}}]}}"#),
        )
        .unwrap();
        drop_token(&path, &url).unwrap();
        let servers = Servers::load(&path).unwrap();
        assert!(servers.find(&url).unwrap().token.is_none());
        assert!(!fs::read_to_string(&path).unwrap().contains("secret"));

        // One that another tool has removed does not come back.
        let other = Url::parse("https://other.persuader.invalid/").unwrap();
        drop_token(&path, &other).unwrap();
        assert!(Servers::load(&path).unwrap().find(&other).is_none());
    }
}

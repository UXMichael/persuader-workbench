//! Commands behind the page "Extensions": what is installed for the user and the
//! open project, the catalog, and changes. The packages and the user's choices
//! are in the crate `persuader-extensions`, because the agent reads them, too; a
//! running agent takes a change over with the next message, except for prompts,
//! which it reads when it starts.

use anyhow::{Context, Result};
use persuader_client::{Server, Servers, extensions as remote};
use persuader_extensions::{Choice, Extension, Extensions, Manifest, Scope, server_source};
use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

#[derive(Debug, Serialize)]
pub struct Overview {
    installed: Vec<Extension>,
    /// Folders that cannot be used and why.
    problems: Vec<String>,
    catalog: Vec<Manifest>,
    /// Where they came from, by their folder, if that is known.
    sources: BTreeMap<PathBuf, String>,
}

/// What a persuader-server offers the user.
#[derive(Debug, Serialize)]
pub struct Offers {
    server: String,
    extensions: Vec<Offer>,
    /// Why there is no answer. Null when the user is not signed in.
    error: Option<String>,
    signed_in: bool,
}

/// Its texts come from others.
#[derive(Debug, Serialize)]
pub struct Offer {
    name: String,
    contents: Value,
    fingerprint: String,
    /// For [`install_extension`].
    source: String,
}

fn load(project: Option<&Path>) -> Extensions {
    let root = project.and_then(git_root);
    let folders: Vec<&Path> = [project, root].into_iter().flatten().collect();
    read(&folders)
}

#[cfg(not(test))]
fn read(folders: &[&Path]) -> Extensions {
    Extensions::load(folders)
}

/// Tests leave the user's extensions and choices alone.
#[cfg(test)]
fn read(folders: &[&Path]) -> Extensions {
    let dirs = folders.iter().map(|dir| (persuader_extensions::project_dir(dir), Scope::Project));
    let state = folders.last().map(|dir| dir.join("state"));
    Extensions::read(&dirs.collect::<Vec<_>>(), state.as_deref())
}

fn git_root(project: &Path) -> Option<&Path> {
    project.ancestors().find(|dir| dir.join(".git").exists())
}

fn overview(project: Option<&Path>) -> Overview {
    let all = load(project);
    Overview {
        sources: all
            .iter()
            .filter_map(|it| Some((it.dir.clone(), all.source_of(it)?)))
            .collect(),
        installed: all.iter().cloned().collect(),
        problems: all.problems,
        catalog: persuader_extensions::catalog(),
    }
}

/// Runs `change` with the installed extensions and returns the new state.
async fn run(
    project: Option<PathBuf>,
    change: impl FnOnce(Extensions, Option<&Path>) -> Result<()> + Send + 'static,
) -> Result<Overview, String> {
    let work = move || {
        let project = project.as_deref();
        change(load(project), project)?;
        Ok(overview(project))
    };
    tokio::task::spawn_blocking(work)
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error: anyhow::Error| format!("{error:#}"))
}

fn find(all: &Extensions, dir: &Path) -> Result<Extension> {
    let found = all.iter().find(|extension| extension.dir == dir);
    found.cloned().context("the extension is no longer installed")
}

#[tauri::command]
pub async fn list_extensions(project: Option<PathBuf>) -> Result<Overview, String> {
    run(project, |_, _| Ok(())).await
}

/// The extensions of all known persuader-servers. One that does not answer hides no other.
#[tauri::command]
pub async fn list_offered_extensions() -> Result<Vec<Offers>, String> {
    let read = || Servers::load(&crate::servers::servers_file()?);
    let servers = tokio::task::spawn_blocking(read)
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| format!("{error:#}"))?;
    let requests: Vec<_> = servers
        .servers
        .into_iter()
        .map(|server| tokio::spawn(offers(server)))
        .collect();
    let mut all = Vec::new();
    for request in requests {
        all.push(request.await.map_err(|error| error.to_string())?);
    }
    Ok(all)
}

async fn offers(server: Server) -> Offers {
    let url = server.url.to_string();
    let signed_in = server.token.is_some();
    let answer = if signed_in { remote::offered(&server).await } else { Ok(Vec::new()) };
    let (offered, error) = match answer {
        Ok(offered) => (offered, None),
        Err(error) => (Vec::new(), Some(format!("{error:#}"))),
    };
    let extensions = offered.into_iter().map(|it| Offer {
        source: server_source(&url, &it.name),
        name: it.name,
        contents: it.contents,
        fingerprint: it.fingerprint,
    });
    Offers { extensions: extensions.collect(), server: url, error, signed_in }
}

/// Loads an extension from a persuader-server; called where waiting is allowed.
fn load_from_server(url: &str, name: &str, folder: &Path) -> Result<()> {
    let url = persuader_client::server_url(url)?;
    let server = crate::servers::known(&url).map_err(anyhow::Error::msg)?;
    if server.token.is_none() {
        anyhow::bail!("you are not signed in to {url}");
    }
    tokio::runtime::Handle::current().block_on(remote::download(&server, name))?.write(folder)
}

/// Copies the extension; it does nothing until the user allows it.
#[tauri::command]
pub async fn install_extension(
    project: Option<PathBuf>,
    source: String,
    scope: Scope,
) -> Result<Overview, String> {
    run(project, move |all, project| {
        let target = match scope {
            Scope::User => persuader_extensions::user_dir()?,
            Scope::Project => {
                let project = project.context("no project is open")?;
                persuader_extensions::project_dir(git_root(project).unwrap_or(project))
            }
        };
        let base = project.unwrap_or(Path::new("."));
        all.install(&source, base, &target, scope, &load_from_server).map(|_| ())
    })
    .await
}

/// Gets the extension in `dir` again from `source`, or from where it came from.
/// Changed files do nothing until the user allows them.
#[tauri::command]
pub async fn update_extension(
    project: Option<PathBuf>,
    dir: PathBuf,
    source: Option<String>,
) -> Result<Overview, String> {
    run(project, move |all, project| {
        let base = project.unwrap_or(Path::new("."));
        all.update(&find(&all, &dir)?, source.as_deref(), base, &load_from_server).map(|_| ())
    })
    .await
}

/// Allows the extension in `dir` as the user has seen it (`fingerprint`).
#[tauri::command]
pub async fn allow_extension(
    project: Option<PathBuf>,
    dir: PathBuf,
    fingerprint: String,
) -> Result<Overview, String> {
    run(project, move |mut all, _| {
        let seen = Extension {
            fingerprint,
            ..find(&all, &dir)?
        };
        all.decide(&seen, Choice::Allow)
    })
    .await
}

#[tauri::command]
pub async fn turn_off_extension(
    project: Option<PathBuf>,
    dir: PathBuf,
) -> Result<Overview, String> {
    run(project, move |mut all, _| {
        let extension = find(&all, &dir)?;
        all.decide(&extension, Choice::TurnOff)
    })
    .await
}

#[tauri::command]
pub async fn remove_extension(
    project: Option<PathBuf>,
    dir: PathBuf,
) -> Result<Overview, String> {
    run(project, move |all, _| {
        persuader_extensions::remove(&all, &find(&all, &dir)?)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn a_server_that_does_not_answer_is_named_with_the_reason() {
        let url = || "http://127.0.0.1:1".parse::<tauri::Url>().unwrap();
        let failed = offers(Server::new(url(), Some("t".into()), None)).await;
        assert!(failed.error.unwrap().contains("could not reach"));
        // Without a token nothing is sent.
        let signed_out = offers(Server::new(url(), None, None)).await;
        assert!(!signed_out.signed_in && signed_out.error.is_none());
    }

    #[tokio::test]
    async fn offers_carry_the_source_to_install_them_from() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url: tauri::Url = format!("http://{}", listener.local_addr().unwrap()).parse().unwrap();
        tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.unwrap();
            let _ = stream.read(&mut [0; 4096]).await;
            let body = r#"[{"name":"kit","contents":{"version":"2"},"fingerprint":"f","bytes":1}]"#;
            let head = format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close", body.len());
            stream.write_all(format!("{head}\r\n\r\n{body}").as_bytes()).await.unwrap();
        });
        let offers = offers(Server::new(url.clone(), Some("t".into()), None)).await;
        assert_eq!(offers.error, None);
        assert_eq!(offers.extensions[0].source, format!("persuader+{url}#kit"));
        assert_eq!(offers.extensions[0].contents["version"], "2");
    }

    #[tokio::test]
    async fn a_project_extension_is_installed_with_the_git_root_and_found_from_below() {
        let temp = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(temp.path().join(".git")).unwrap();
        let below = temp.path().join("app");
        std::fs::create_dir(&below).unwrap();
        let project = Some(below.clone());
        let source = "testing".to_string();
        let seen = install_extension(project.clone(), source, Scope::Project).await.unwrap();
        let ours = |view: &Overview| {
            let dir = temp.path().join(".persuader/extensions/testing");
            view.installed.iter().find(|it| it.dir == dir).cloned()
        };
        let extension = ours(&seen).unwrap();
        let value = serde_json::to_value(&extension).unwrap();
        assert_eq!((&value["scope"], &value["state"]), (&"project".into(), &"new".into()));
        assert_eq!(value["skills"][0], "test-design");
        assert!(seen.catalog.iter().any(|entry| entry.name == "testing"));

        // Only what the user has seen can be allowed.
        let stale = allow_extension(project.clone(), extension.dir.clone(), "x".into()).await;
        assert!(stale.unwrap_err().contains("have changed"));
        let other = remove_extension(project.clone(), below.clone()).await;
        assert!(other.is_err() && below.exists());
        assert!(install_extension(None, "testing".into(), Scope::Project).await.is_err());
    }

    #[tokio::test]
    async fn an_update_comes_from_the_known_source_and_needs_a_new_permission() {
        let temp = tempfile::tempdir().unwrap();
        let source = temp.path().join("source");
        std::fs::create_dir_all(source.join("commands")).unwrap();
        std::fs::write(source.join("extension.json"), r#"{"name": "kit", "version": "1.0.0"}"#).unwrap();
        std::fs::write(source.join("commands/go.md"), "Go.").unwrap();
        let project = Some(temp.path().join("project"));
        std::fs::create_dir_all(project.as_ref().unwrap()).unwrap();
        let state = |view: &Overview| serde_json::to_value(&view.installed[0]).unwrap()["state"].clone();

        let source_name = source.to_string_lossy().into_owned();
        let seen = install_extension(project.clone(), source_name, Scope::Project).await.unwrap();
        let kit = seen.installed[0].clone();
        let seen = allow_extension(project.clone(), kit.dir.clone(), kit.fingerprint.clone()).await;
        assert_eq!(state(&seen.unwrap()), "on");

        let same = update_extension(project.clone(), kit.dir.clone(), None).await.unwrap();
        assert_eq!((state(&same), &same.installed[0].fingerprint), ("on".into(), &kit.fingerprint));
        std::fs::write(source.join("commands/stay.md"), "Stay.").unwrap();
        let new = update_extension(project.clone(), kit.dir.clone(), None).await.unwrap();
        assert_eq!(state(&new), "changed");
        assert!(kit.dir.join("commands/stay.md").is_file());

        // Another extension does not take its place.
        let other = update_extension(project, kit.dir.clone(), Some("testing".into())).await;
        assert!(other.unwrap_err().contains("another extension"));
    }
}

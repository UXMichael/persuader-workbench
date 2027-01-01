//! Commands behind the tab "From the server" of the page "Knowledge": the topics of the persuader-servers and the
//! knowledge areas that are connected to them. The sync itself is `persuader_client::sync`, An agent need
//! not run for it; a running one finds new documents with its next search ([`search`]).

use anyhow::{Context, Result};
use futures::future::BoxFuture;
use persuader_adk::documents::{Found, Passage};
use persuader_client::{
    Server, Servers,
    knowledge::{self, Topic},
    sync::{Choice, Connections, Report},
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use tauri::Url;

/// Passages of one server for a question.
const MAX_PASSAGES: usize = 8;

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Scope {
    Project,
    User,
}

#[derive(Debug, Serialize)]
pub struct ServerTopics {
    server: Url,
    signed_in: bool,
    /// Their texts come from others.
    topics: Vec<Topic>,
    /// Why there is no answer. Null when the user is not signed in.
    error: Option<String>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Connected {
    scope: Scope,
    area: String,
    server: Url,
    /// Key of the topic.
    topic: String,
    name: String,
    /// In seconds since 1970.
    synced: Option<u64>,
}

/// Where the agent finds the documents of `scope`.
fn documents_dir(project: &Path, scope: Scope) -> Result<PathBuf> {
    match scope {
        Scope::User => {
            let config = persuader_config::default_config_path()?;
            Ok(config.with_file_name("docs"))
        }
        Scope::Project => {
            crate::config::ensure_project(project)?;
            let root = crate::config::git_root(project).unwrap_or(project);
            Ok(persuader_config::project_path(root, ".persuader/docs"))
        }
    }
}

fn connections(project: &Path, scope: Scope) -> Result<Connections> {
    let state = persuader_config::state_dir().context("could not find the home directory")?;
    Ok(Connections::new(&documents_dir(project, scope)?, &state))
}

/// Lets the servers search the areas of `project` that are connected to topics there, for the agents: they know the
/// documents by their meaning, also PDFs. Only topics that the user has connected are asked about.
pub fn search(
    project: PathBuf,
    query: String,
    areas: Option<Vec<String>>,
) -> BoxFuture<'static, Result<Found>> {
    Box::pin(async move {
        let mut found = Found::default();
        for (server, topics) in topics_of(&project, areas.as_deref())? {
            let keys: Vec<String> = topics.iter().map(|(topic, _)| topic.clone()).collect();
            let asked = async {
                let server = known(server.clone()).await.map_err(anyhow::Error::msg)?;
                knowledge::search(&server, &keys, &query, MAX_PASSAGES).await
            };
            match asked.await {
                Ok(passages) => {
                    found.passages.extend(passages.into_iter().map(|it| Passage {
                        place: [it.document, it.title].join(" ").trim().to_owned(),
                        text: it.text,
                    }));
                    found.areas.extend(topics.into_iter().map(|(_, area)| area));
                }
                // The copies on this computer are searched then.
                Err(error) => found.problem = Some(format!("{server}: {error:#}")),
            }
        }
        Ok(found)
    })
}

/// By server the topics with their areas.
type Topics = BTreeMap<Url, Vec<(String, String)>>;

fn topics_of(project: &Path, areas: Option<&[String]>) -> Result<Topics> {
    let mut all = Topics::new();
    for scope in [Scope::Project, Scope::User] {
        for it in connections(project, scope)?.list()? {
            if areas.is_none_or(|areas| areas.iter().any(|area| area.eq_ignore_ascii_case(&it.area))) {
                all.entry(it.server).or_default().push((it.topic, it.area));
            }
        }
    }
    Ok(all)
}

fn text(error: anyhow::Error) -> String {
    format!("{error:#}")
}

/// Reading the keychain may wait for the user.
async fn known(url: Url) -> Result<Server, String> {
    let server = tokio::task::spawn_blocking(move || crate::servers::known(&url))
        .await
        .map_err(|error| error.to_string())??;
    if server.token.is_none() {
        return Err(format!("you are not signed in to {}", server.url));
    }
    Ok(server)
}

/// The topics of all known persuader-servers. One that does not answer hides no other.
#[tauri::command]
pub async fn list_topics() -> Result<Vec<ServerTopics>, String> {
    let read = || Servers::load(&crate::servers::servers_file()?);
    let servers = tokio::task::spawn_blocking(read)
        .await
        .map_err(|error| error.to_string())?
        .map_err(text)?;
    let ask = |server: Server| async move {
        let signed_in = server.token.is_some();
        let answer = if signed_in { knowledge::topics(&server).await } else { Ok(Vec::new()) };
        let (topics, error) = match answer {
            Ok(topics) => (topics, None),
            Err(error) => (Vec::new(), Some(text(error))),
        };
        ServerTopics { server: server.url, signed_in, topics, error }
    };
    let requests: Vec<_> = servers
        .servers
        .into_iter()
        .map(|server| tokio::spawn(ask(server)))
        .collect();
    let mut all = Vec::new();
    for request in requests {
        all.push(request.await.map_err(|error| error.to_string())?);
    }
    Ok(all)
}

/// The areas of the project, then those for all projects. Asks no server.
#[tauri::command(async)]
pub fn list_connected_topics(project: PathBuf) -> Result<Vec<Connected>, String> {
    let mut all = Vec::new();
    for scope in [Scope::Project, Scope::User] {
        let connections = connections(&project, scope).and_then(|it| it.list()).map_err(text)?;
        all.extend(connections.into_iter().map(|it| Connected {
            scope,
            area: it.area,
            server: it.server,
            topic: it.topic,
            name: it.name,
            synced: it.synced,
        }));
    }
    Ok(all)
}

/// Returns the name of the area as its folder is spelled.
#[tauri::command]
pub async fn connect_topic(
    project: PathBuf,
    scope: Scope,
    server: Url,
    topic: String,
    area: String,
) -> Result<String, String> {
    let server = known(server).await?;
    let connections = connections(&project, scope).map_err(text)?;
    connections.connect(&server, &topic, &area).await.map_err(text)
}

/// The documents stay.
#[tauri::command(async)]
pub fn disconnect_topic(project: PathBuf, scope: Scope, area: String) -> Result<(), String> {
    connections(&project, scope).and_then(|it| it.disconnect(&area)).map_err(text)
}

/// Loads what is new and carries out the `choices` of the user, by name of the document.
#[tauri::command]
pub async fn sync_topic(
    project: PathBuf,
    scope: Scope,
    server: Url,
    area: String,
    choices: HashMap<String, Choice>,
) -> Result<Report, String> {
    let server = known(server).await?;
    let connections = connections(&project, scope).map_err(text)?;
    connections.sync(&server, &area, &choices).await.map_err(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn documents_of_a_project_are_at_its_git_root() {
        let temp = tempfile::tempdir().unwrap();
        let nested = temp.path().join("a/b");
        std::fs::create_dir_all(&nested).unwrap();
        std::fs::create_dir(temp.path().join(".git")).unwrap();
        let dir = documents_dir(&nested, Scope::Project).unwrap();
        assert_eq!(dir, temp.path().join(".persuader/docs"));
        assert!(documents_dir(Path::new("nowhere"), Scope::Project).is_err());
    }
}

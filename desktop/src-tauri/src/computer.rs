//! The runner of the app: as long as it runs, also without its window, it works off the runs that the user has started for
//! this computer somewhere else, such as in a browser. How is in `persuader_runs::claims::computer`.
//!
//! It asks each server the user is signed in to, with their sign-in, and gets only their own runs.

use crate::{servers, settings, workflows};
use anyhow::{Context, Result};
use persuader_client::{Server, Servers};
use persuader_runs::claims::{self, Work, computer::Computer};
use persuader_runs::Runs;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, SystemTime};
use tauri::Url;
use tokio::sync::watch;
use tokio::task::JoinHandle;
use uuid::Uuid;

/// Runs of one server at the same time.
const PARALLEL: usize = 2;
/// How often it is looked whether the user has signed in or out.
const LOOK: Duration = Duration::from_secs(5);
/// How long a run may take to be given back when the app ends. The server waits for the lease otherwise.
const GOODBYE: Duration = Duration::from_secs(4);

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// What works in the background.
#[derive(Default)]
pub struct Background {
    /// How many runs it works at.
    working: Arc<AtomicUsize>,
    /// For how many servers it is there.
    servers: Arc<AtomicUsize>,
    stop: Mutex<Option<(watch::Sender<bool>, tauri::async_runtime::JoinHandle<()>)>>,
}

impl Background {
    pub fn is_working(&self) -> bool {
        self.working.load(Ordering::Relaxed) > 0
    }

    /// Whether a run can come from somewhere.
    pub fn is_waiting(&self) -> bool {
        self.servers.load(Ordering::Relaxed) > 0
    }

    pub fn start(&self, runs: Runs) {
        let (stop, stopping) = watch::channel(false);
        let (working, servers) = (Arc::clone(&self.working), Arc::clone(&self.servers));
        let serving = tauri::async_runtime::spawn(async move {
            if let Err(error) = serve(runs, working, servers, stopping).await {
                eprintln!("no runs of other places come to this computer: {error:#}");
            }
        });
        *lock(&self.stop) = Some((stop, serving));
    }

    /// Gives the runs back, so that they can go on at the next start.
    pub async fn stop(&self) {
        let Some((stop, serving)) = lock(&self.stop).take() else {
            return;
        };
        let _ = stop.send(true);
        let _ = tokio::time::timeout(GOODBYE, serving).await;
    }
}

/// `servers.json` as it was read last. Reading it anew asks the keychain, which must not happen every few seconds.
#[derive(Default)]
struct Known {
    read: Mutex<Option<(SystemTime, Servers)>>,
}

impl Known {
    fn all(&self) -> Result<Vec<Server>> {
        let path = servers::servers_file()?;
        let Ok(changed) = path.metadata().and_then(|file| file.modified()) else {
            return Ok(Vec::new());
        };
        let mut read = lock(&self.read);
        if read.as_ref().is_none_or(|(known, _)| *known != changed) {
            *read = Some((changed, Servers::load(&path)?));
        }
        Ok(read
            .as_ref()
            .map(|(_, all)| all.servers.clone())
            .unwrap_or_default())
    }

    fn find(&self, url: &Url) -> Result<Server> {
        let all = self.all()?;
        let found = all.into_iter().find(|server| server.url == *url);
        found.with_context(|| format!("{url} is no known server"))
    }
}

/// The folder that belongs to a project; the one opened last, if there are several.
fn workspace_of(settings: &settings::Settings, server: &Url, project: Uuid) -> Option<PathBuf> {
    let project = project.to_string();
    let belongs = |path: &&String| {
        settings.workspace_projects.get(*path).is_some_and(|own| {
            own.project.eq_ignore_ascii_case(&project)
                && Url::parse(&own.server).is_ok_and(|url| url == *server)
        })
    };
    let known = settings.projects.iter();
    known
        .chain(settings.workspace_projects.keys())
        .find(belongs)
        .map(PathBuf::from)
}

fn name() -> String {
    let name = gethostname::gethostname().to_string_lossy().into_owned();
    if name.trim().is_empty() { "Computer".to_owned() } else { name }
}

async fn serve(
    runs: Runs,
    working: Arc<AtomicUsize>,
    count: Arc<AtomicUsize>,
    mut stopping: watch::Receiver<bool>,
) -> Result<()> {
    let state = persuader_config::state_dir().context("could not find the home directory")?;
    let id = tokio::task::spawn_blocking(settings::computer).await?;
    let id = id.map_err(anyhow::Error::msg)?;
    let known = Arc::new(Known::default());
    let mut serving: HashMap<Url, (watch::Sender<bool>, JoinHandle<()>)> = HashMap::new();
    loop {
        let all = Arc::clone(&known);
        let all = tokio::task::spawn_blocking(move || all.all()).await?;
        // A file that is being written is read again the next time.
        if let Ok(all) = all {
            let signed_in = all.into_iter().filter(|server| server.token.is_some());
            let wanted: Vec<Url> = signed_in.map(|server| server.url).collect();
            serving.retain(|url, (stop, _)| {
                let stays = wanted.contains(url);
                if !stays {
                    let _ = stop.send(true);
                }
                stays
            });
            for url in wanted {
                if serving.contains_key(&url) {
                    continue;
                }
                let known = Arc::clone(&known);
                let computer = Computer {
                    url: url.clone(),
                    id,
                    name: name(),
                    version: env!("CARGO_PKG_VERSION"),
                    connect: Arc::new(move |url| known.find(url)),
                    workspace: Arc::new(|server, project| {
                        let settings = settings::load_settings().ok()?;
                        workspace_of(settings.settings(), server, project)
                    }),
                    surroundings: workflows::surroundings(),
                    runs: runs.clone(),
                    state: state.clone(),
                    working: Arc::clone(&working),
                };
                let (stop, stopped) = watch::channel(false);
                let work = claims::serve(Arc::new(computer) as Arc<dyn Work>, PARALLEL, stopped);
                serving.insert(url, (stop, tokio::spawn(work)));
            }
            count.store(serving.len(), Ordering::Relaxed);
        }
        tokio::select! {
            () = tokio::time::sleep(LOOK) => {}
            _ = stopping.wait_for(|stop| *stop) => break,
        }
    }
    for (stop, _) in serving.values() {
        let _ = stop.send(true);
    }
    for (_, work) in serving.into_values() {
        let _ = work.await;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_run_goes_to_the_workspace_of_its_project() {
        let project = Uuid::new_v4();
        let own = |server: &str| json!({ "server": server, "project": project, "name": "Shop" });
        let settings: settings::Settings = serde_json::from_value(json!({
            "projects": ["/other", "/new", "/old"],
            "workspaceProjects": {
                "/old": own("https://a.example.com/"),
                "/new": own("https://a.example.com"),
                "/other": own("https://b.example.com/"),
            },
        }))
        .unwrap();
        let find = |server: &str, project| {
            workspace_of(&settings, &server.parse().unwrap(), project)
        };
        assert_eq!(find("https://a.example.com/", project), Some("/new".into()));
        assert_eq!(find("https://b.example.com/", project), Some("/other".into()));
        assert_eq!(find("https://c.example.com/", project), None);
        assert_eq!(find("https://a.example.com/", Uuid::new_v4()), None);
    }
}

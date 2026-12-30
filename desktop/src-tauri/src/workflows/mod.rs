//! Runs workflows of agents that a persuader-server keeps. `engine.rs` goes along the lines, `steps.rs` lets agents
//! work, `tools.rs` gives them the boards of the project, `places.rs` keeps those apart that change files, `run.rs`
//! holds a run and its file. Here are the commands of the window and what goes to the server.
//!
//! A workflow comes from others: nothing of it runs before the user starts it, and its MCP servers only after the user
//! has allowed exactly their definition. What its agents do asks as in a chat, by the user's own rules.

mod engine;
#[cfg(test)]
mod engine_tests;
mod pictures;
mod places;
mod run;
#[cfg(test)]
mod run_tests;
mod steps;
pub mod tools;

use crate::{servers, worktrees};
use anyhow::{Context, Result, bail, ensure};
use chrono::Utc;
use engine::{Named, Plan};
use persuader_client::Server;
use persuader_workflows::{
    Agent, MAX_TEXT, McpServer, PROJECT_SERVER, ProjectAccess, RunState, Transport, Workflow,
};
use run::{Kept, News, Persuader, Run, Worker};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock, PoisonError};
use std::time::Duration;
use tauri::{State, Url, ipc::Channel};
use tokio::sync::Notify;
use uuid::Uuid;

/// Changes that follow each other closely are sent together.
const GATHER: Duration = Duration::from_secs(1);
/// When a server that could not be reached is asked again.
const PATIENCE: Duration = Duration::from_secs(30);

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

fn text(error: anyhow::Error) -> String {
    format!("{error:#}")
}

/// The runs on this computer.
#[derive(Clone)]
pub struct Runs(Arc<Inner>);

struct Inner {
    runs: Mutex<HashMap<Uuid, Arc<Run>>>,
    /// The window; the last one that asked.
    watcher: Mutex<Option<Channel<News>>>,
    /// Something is to be sent.
    unsent: Arc<Notify>,
    worker: Arc<dyn Worker>,
    dirs: OnceLock<Dirs>,
}

struct Dirs {
    /// The files of the runs.
    runs: PathBuf,
    worktrees: PathBuf,
    /// The MCP servers that the user has allowed.
    allowed: PathBuf,
}

impl Default for Runs {
    fn default() -> Self {
        Self::new(Arc::new(Persuader))
    }
}

impl Runs {
    fn new(worker: Arc<dyn Worker>) -> Self {
        Self(Arc::new(Inner {
            runs: Mutex::default(),
            watcher: Mutex::default(),
            unsent: Arc::default(),
            worker,
            dirs: OnceLock::new(),
        }))
    }

    /// Takes up the runs of the last time and sends what the servers do not have yet, as long as the app runs.
    pub async fn serve(self) {
        match persuader_config::state_dir().context("could not find the home directory") {
            Ok(state) => self.open(&state),
            Err(error) => return eprintln!("workflows cannot run: {error:#}"),
        }
        loop {
            let everything_sent = self.send_all().await;
            let news = self.0.unsent.notified();
            match everything_sent {
                true => news.await,
                false => _ = tokio::time::timeout(PATIENCE, news).await,
            }
            tokio::time::sleep(GATHER).await;
        }
    }

    fn open(&self, state: &Path) {
        let dirs = Dirs {
            runs: state.join("runs"),
            worktrees: state.join("worktrees"),
            allowed: state.join("workflow-servers.json"),
        };
        let files = fs::read_dir(&dirs.runs)
            .into_iter()
            .flatten()
            .flatten()
            .map(|entry| entry.path());
        let (files, others): (Vec<PathBuf>, Vec<PathBuf>) =
            files.partition(|path| path.extension().is_some_and(|end| end == "json"));
        // Left from runs that are over.
        for lock in others
            .iter()
            .filter(|path| !path.with_extension("json").exists())
        {
            let _ = fs::remove_file(lock);
        }
        let _ = self.0.dirs.set(dirs);
        for file in files {
            if let Err(error) = Run::load(&file).and_then(|kept| self.add(kept)) {
                // One damaged file must not hide the others.
                eprintln!("a run was left out: {error:#}");
            }
        }
    }

    fn dirs(&self) -> Result<&Dirs> {
        self.0.dirs.get().context("the app is still starting")
    }

    fn add(&self, kept: Kept) -> Result<Option<Arc<Run>>> {
        let dirs = self.dirs()?;
        let inner = Arc::downgrade(&self.0);
        let tell = Arc::new(move |news: News| {
            let Some(inner) = inner.upgrade() else { return };
            if matches!(news, News::Run { .. }) {
                inner.unsent.notify_one();
            }
            if let Some(watcher) = &*lock(&inner.watcher) {
                let _ = watcher.send(news);
            }
        });
        let worker = Arc::clone(&self.0.worker);
        let run = Run::open(&dirs.runs, dirs.worktrees.clone(), kept, worker, tell)?;
        if let Some(run) = &run {
            lock(&self.0.runs).insert(run.id, Arc::clone(run));
        }
        Ok(run)
    }

    fn all(&self) -> Vec<Arc<Run>> {
        lock(&self.0.runs).values().cloned().collect()
    }

    fn get(&self, id: Uuid) -> Result<Arc<Run>, String> {
        let run = lock(&self.0.runs).get(&id).cloned();
        run.ok_or_else(|| "the run is not on this computer".to_owned())
    }

    /// Whether a run goes on at the moment; one that only waits for an approval does not.
    pub fn are_working(&self) -> bool {
        self.all().iter().any(|run| run.is_working())
    }

    /// Whether a run works in `folder` or wants to go on there.
    pub fn needs(&self, folder: &Path) -> bool {
        self.all().iter().any(|run| run.needs(folder))
    }

    /// Whether the servers have everything now.
    async fn send_all(&self) -> bool {
        let mut everything = true;
        for run in self.all() {
            let kept = run.kept();
            if kept.sent >= kept.revision {
                continue;
            }
            match send(&kept).await {
                Ok(()) => run.sent(kept.revision),
                Err(error) => {
                    eprintln!("a run was not sent: {error:#}");
                    everything = false;
                }
            }
        }
        everything
    }
}

async fn known(url: &Url) -> Result<Server> {
    let url = url.clone();
    // Reading the keychain may wait for the user.
    let server = tokio::task::spawn_blocking(move || servers::known(&url)).await?;
    let server = server.map_err(anyhow::Error::msg)?;
    ensure!(
        server.token.is_some(),
        "you are not signed in to {}",
        server.url
    );
    Ok(server)
}

/// What an agent may do with the project of a run; None when it has no access.
async fn project_of(
    kept: &Kept,
    agent: &Named<Agent>,
    decides: bool,
) -> Result<Option<tools::Project>> {
    let access = agent.definition.project;
    if access == ProjectAccess::None {
        return Ok(None);
    }
    ensure!(
        agent
            .definition
            .servers
            .iter()
            .all(|server| server.name != PROJECT_SERVER),
        "an MCP server of `{}` has the name `{PROJECT_SERVER}`, which is that of the access to the project",
        agent.name
    );
    let id = kept
        .project
        .context("the run was started before its agents could work with the project")?;
    let server = Arc::new(known(&kept.server).await?);
    Ok(Some(tools::Project {
        id,
        agent: agent.name.clone(),
        // Who only decides where it goes on changes nothing, as with files.
        writes: access == ProjectAccess::Write && !decides,
        send: Arc::new(move |method, path, body| {
            let server = Arc::clone(&server);
            Box::pin(async move {
                persuader_client::request(&server, method, &path, body.as_ref()).await
            })
        }),
    }))
}

async fn send(kept: &Kept) -> Result<()> {
    let server = known(&kept.server).await?;
    let path = format!("/api/v1/runs/{}", kept.id);
    let answer = persuader_client::request(&server, "PUT", &path, Some(&kept.draft())).await?;
    match answer.status {
        200..300 => Ok(()),
        // The workflow was deleted, and its runs with it.
        404 if kept.state.is_over() => Ok(()),
        status => bail!("{} answered with {status}", server.url),
    }
}

async fn get<T: serde::de::DeserializeOwned>(server: &Server, path: &str) -> Result<T> {
    let answer = persuader_client::request(server, "GET", path, None).await?;
    match answer.status {
        200..300 => serde_json::from_value(answer.body).with_context(|| {
            format!(
                "{} answered with something this version does not know",
                server.url
            )
        }),
        401 => bail!("the session at {} has ended; sign in again", server.url),
        404 => bail!("{} does not have it any more", server.url),
        status => bail!("{} answered with {status}", server.url),
    }
}

// What the server says; the pages read more of it.

#[derive(Deserialize)]
struct Id {
    id: Uuid,
}

#[derive(Deserialize)]
struct Me {
    id: Uuid,
    name: String,
}

#[derive(Deserialize)]
struct Found {
    project: Id,
    work: bool,
}

#[derive(Deserialize)]
struct Entry<T> {
    id: Uuid,
    name: String,
    definition: T,
    version: i64,
}

#[derive(Deserialize)]
struct InProject {
    agents: Vec<Entry<Agent>>,
    workflows: Vec<Entry<Workflow>>,
}

/// The workflow with all it uses, its version and its project.
async fn fetch(server: &Server, workflow: Uuid) -> Result<(Plan, i64, Uuid)> {
    let found: Found = get(server, &format!("/api/v1/workflows/{workflow}")).await?;
    ensure!(found.work, "you may only look at this workflow");
    let all: InProject = get(
        server,
        &format!("/api/v1/projects/{}/workflows", found.project.id),
    )
    .await?;
    let (plan, version) = plan(all, workflow)?;
    Ok((plan, version, found.project.id))
}

fn plan(all: InProject, root: Uuid) -> Result<(Plan, i64)> {
    let mut workflows: HashMap<Uuid, Entry<Workflow>> = all
        .workflows
        .into_iter()
        .map(|entry| (entry.id, entry))
        .collect();
    let mut agents: HashMap<Uuid, Entry<Agent>> = all
        .agents
        .into_iter()
        .map(|entry| (entry.id, entry))
        .collect();
    let version = workflows
        .get(&root)
        .context("the workflow does not exist any more")?
        .version;
    let mut plan = Plan {
        root,
        workflows: HashMap::new(),
        agents: HashMap::new(),
    };
    let mut open = vec![root];
    while let Some(id) = open.pop() {
        let Some(Entry {
            name, definition, ..
        }) = workflows.remove(&id)
        else {
            continue;
        };
        open.extend(definition.workflows());
        for agent in definition.agents() {
            if let Some(Entry {
                name, definition, ..
            }) = agents.remove(&agent)
            {
                plan.agents.insert(agent, Named { name, definition });
            }
        }
        plan.workflows.insert(id, Named { name, definition });
    }
    Ok((plan, version))
}

/// Exactly what would run, as the user allows it.
fn fingerprint(server: &McpServer) -> String {
    serde_json::to_string(server).unwrap_or_default()
}

fn servers_of(plan: &Plan) -> impl Iterator<Item = (&str, &McpServer)> {
    plan.agents.values().flat_map(|agent| {
        agent
            .definition
            .servers
            .iter()
            .map(|server| (agent.name.as_str(), server))
    })
}

fn load_allowed(file: &Path) -> Result<BTreeSet<String>> {
    match fs::read_to_string(file) {
        Ok(text) => {
            serde_json::from_str(&text).with_context(|| format!("{} is damaged", file.display()))
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(BTreeSet::new()),
        Err(error) => Err(error).with_context(|| format!("could not read {}", file.display())),
    }
}

/// Fails if the plan has an MCP server that the user has not seen; remembers those they have allowed now.
fn check_allowed(file: &Path, plan: &Plan, now: &[McpServer]) -> Result<()> {
    let mut allowed = load_allowed(file)?;
    let before = allowed.len();
    let now: BTreeSet<String> = now.iter().map(fingerprint).collect();
    for (agent, server) in servers_of(plan) {
        let print = fingerprint(server);
        if !allowed.contains(&print) {
            ensure!(
                now.contains(&print),
                "you have not allowed the MCP server `{}` of `{agent}` yet",
                server.name
            );
            allowed.insert(print);
        }
    }
    if allowed.len() > before {
        fs::write(file, serde_json::to_string_pretty(&allowed)?)
            .with_context(|| format!("could not write {}", file.display()))?;
    }
    Ok(())
}

/// What the user has to know before a workflow starts.
#[derive(Debug, Serialize)]
pub struct Prepared {
    version: i64,
    /// Why it cannot run.
    problem: Option<String>,
    servers: Vec<WantedServer>,
    /// The models that its agents name.
    models: BTreeSet<String>,
    /// The names of the agents that may create and change boards, work items and milestones.
    changes_project: BTreeSet<String>,
}

#[derive(Debug, Serialize)]
struct WantedServer {
    /// The name of an agent that uses it.
    agent: String,
    server: McpServer,
    /// Whether the user has allowed it before.
    allowed: bool,
    /// Environment variables that it needs and that are not set.
    missing: Vec<String>,
}

fn prepared(
    plan: &Plan,
    version: i64,
    allowed: &BTreeSet<String>,
    is_set: impl Fn(&str) -> bool,
) -> Prepared {
    let mut seen = HashSet::new();
    let mut servers: Vec<WantedServer> = servers_of(plan)
        .filter(|(_, server)| seen.insert(fingerprint(server)))
        .map(|(agent, server)| {
            let names = match &server.transport {
                Transport::Program { env, .. } => env.clone(),
                Transport::Http { token_env, .. } => token_env.iter().cloned().collect(),
            };
            WantedServer {
                agent: agent.to_owned(),
                allowed: allowed.contains(&fingerprint(server)),
                server: server.clone(),
                missing: names.into_iter().filter(|name| !is_set(name)).collect(),
            }
        })
        .collect();
    servers.sort_by(|one, other| {
        (&one.agent, &one.server.name).cmp(&(&other.agent, &other.server.name))
    });
    Prepared {
        version,
        problem: plan.check().err().map(text),
        servers,
        models: plan
            .agents
            .values()
            .filter_map(|agent| agent.definition.model.clone())
            .collect(),
        changes_project: plan
            .agents
            .values()
            .filter(|agent| agent.definition.project == ProjectAccess::Write)
            .map(|agent| agent.name.clone())
            .collect(),
    }
}

#[tauri::command]
pub async fn prepare_run(
    runs: State<'_, Runs>,
    server: Url,
    workflow: Uuid,
) -> Result<Prepared, String> {
    let prepare = async {
        let (plan, version, _) = fetch(&known(&server).await?, workflow).await?;
        let allowed = load_allowed(&runs.dirs()?.allowed)?;
        Ok(prepared(&plan, version, &allowed, |name| {
            std::env::var_os(name).is_some()
        }))
    };
    prepare.await.map_err(text)
}

/// What the user has chosen in the window.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Start {
    server: Url,
    workflow: Uuid,
    /// The one that the user has seen.
    version: i64,
    workspace: PathBuf,
    task: String,
    /// Whether the run gets a Git worktree for itself.
    own_worktree: bool,
    /// Models that the user does not have.
    replaced: HashSet<String>,
    /// MCP servers that the user has allowed now.
    allowed: Vec<McpServer>,
}

#[tauri::command]
pub async fn start_run(runs: State<'_, Runs>, start: Start) -> Result<Uuid, String> {
    let runs = runs.inner().clone();
    let begin = async {
        let server = known(&start.server).await?;
        let (plan, version, project) = fetch(&server, start.workflow).await?;
        ensure!(
            version == start.version,
            "the workflow was changed meanwhile; look at it again"
        );
        let me: Me = get(&server, "/api/v1/me").await?;
        tokio::task::spawn_blocking(move || runs.begin(start, plan, project, me)).await?
    };
    let run = begin.await.map_err(text)?;
    run.go();
    Ok(run.id)
}

impl Runs {
    /// Makes the run; it does not go yet.
    fn begin(&self, start: Start, plan: Plan, project: Uuid, me: Me) -> Result<Arc<Run>> {
        plan.check()?;
        crate::config::ensure_project(&start.workspace)?;
        ensure!(
            start.task.chars().count() <= MAX_TEXT,
            "the text is too long"
        );
        let dirs = self.dirs()?;
        check_allowed(&dirs.allowed, &plan, &start.allowed)?;
        let own = match start.own_worktree {
            true => {
                let title = &plan.workflows[&plan.root].name;
                Some(worktrees::create(
                    &dirs.worktrees,
                    &start.workspace,
                    title,
                    "",
                )?)
            }
            false => None,
        };
        let now = Utc::now();
        let kept = Kept {
            id: Uuid::new_v4(),
            server: start.server,
            user_id: me.id,
            user: me.name,
            project: Some(project),
            workflow: start.workflow,
            version: start.version,
            plan,
            task: start.task.trim().to_owned(),
            folder: own
                .as_ref()
                .map_or_else(|| start.workspace.clone(), |own| own.folder.clone()),
            workspace: start.workspace,
            worktree: own.map(|own| own.path),
            replaced: start.replaced,
            state: RunState::Running,
            records: vec![],
            places: HashMap::new(),
            notes: HashMap::new(),
            revision: 0,
            sent: 0,
            started_at: now,
            updated_at: now,
            problem: None,
        };
        self.add(kept)?.context("the run could not be created")
    }
}

/// Tells the runs of this computer now and their changes from now on. There is one window, so the last one counts.
#[tauri::command]
pub fn watch_runs(runs: State<'_, Runs>, news: Channel<News>) {
    *lock(&runs.0.watcher) = Some(news);
    for run in runs.all() {
        run.tell_all();
    }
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

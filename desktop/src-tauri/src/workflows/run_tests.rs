use super::*;
use crate::agent::AgentEvent;
use crate::workflows::engine::{Answer, Boxed, Job};
use crate::workflows::run::Activity;
use persuader_workflows::{Line, Outcome, RecordState, Step, StepKind};
use std::time::Instant;

const AGENT: Uuid = Uuid::from_u128(1);
const MAIN: Uuid = Uuid::from_u128(10);

/// Steps named `Slow` never end, the others answer at once; `Bad` fails the first time.
#[derive(Default)]
struct Fake {
    jobs: Mutex<Vec<String>>,
}

impl Worker for Fake {
    fn work(&self, _: Arc<Run>, job: Job) -> Boxed<Result<Answer, String>> {
        let mut jobs = lock(&self.jobs);
        jobs.push(format!("{}{}", job.step, job.round));
        let times = jobs
            .iter()
            .filter(|other| **other == format!("{}{}", job.step, job.round))
            .count();
        Box::pin(async move {
            match (job.name.as_str(), times) {
                ("Slow", 1) => std::future::pending().await,
                ("Bad", 1) => Err("it broke".to_owned()),
                (name, _) => Ok(Answer {
                    text: format!("{name} is done"),
                    ..Answer::default()
                }),
            }
        })
    }
}

fn agent(name: &str) -> Step {
    let kind = StepKind::Agent {
        agent: Some(AGENT),
        task: "Work".into(),
        retry: false,
    };
    Step {
        id: name.to_lowercase(),
        name: name.into(),
        x: 0.0,
        y: 0.0,
        kind,
    }
}

fn approval(name: &str) -> Step {
    Step {
        kind: StepKind::Approval {
            task: "Fine?".into(),
        },
        ..agent(name)
    }
}

fn plan_of(steps: Vec<Step>, lines: &str, server: Option<McpServer>) -> Plan {
    let line = |text: &str| {
        let (from, to) = text.split_once('>').unwrap();
        let outcome = text.starts_with("look>").then_some(Outcome::Approved);
        Line {
            id: text.into(),
            from: from.into(),
            to: to.into(),
            name: String::new(),
            rule: None,
            outcome,
        }
    };
    let definition = Workflow {
        steps,
        lines: lines.split(' ').map(line).collect(),
        ..Workflow::default()
    };
    let worker = Agent {
        servers: server.into_iter().collect(),
        model: Some("a/b".into()),
        ..Agent::default()
    };
    Plan {
        root: MAIN,
        workflows: HashMap::from([(
            MAIN,
            Named {
                name: "Test".into(),
                definition,
            },
        )]),
        agents: HashMap::from([(
            AGENT,
            Named {
                name: "Worker".into(),
                definition: worker,
            },
        )]),
    }
}

struct Setting {
    home: tempfile::TempDir,
    worker: Arc<Fake>,
    runs: Runs,
}

fn setting() -> Setting {
    let home = tempfile::tempdir().unwrap();
    fs::create_dir(home.path().join("app")).unwrap();
    let worker = Arc::new(Fake::default());
    let runs = Runs::new(worker.clone());
    runs.open(home.path());
    Setting { home, worker, runs }
}

impl Setting {
    fn start(&self) -> Start {
        Start {
            server: "https://server.example/".parse().unwrap(),
            workflow: MAIN,
            version: 3,
            workspace: self.home.path().join("app"),
            task: " Build it ".into(),
            own_worktree: false,
            replaced: HashSet::new(),
            allowed: vec![],
        }
    }

    fn begin(&self, plan: Plan) -> Arc<Run> {
        self.runs.begin(self.start(), plan, PROJECT, me()).unwrap()
    }
}

/// The project of the workflow.
const PROJECT: Uuid = Uuid::from_u128(6);

fn me() -> Me {
    Me {
        id: Uuid::from_u128(5),
        name: "Ada".into(),
    }
}

async fn until(run: &Run, wanted: impl Fn(&Kept) -> bool) -> Kept {
    let start = Instant::now();
    loop {
        let kept = run.kept();
        if wanted(&kept) {
            return kept;
        }
        assert!(
            start.elapsed() < Duration::from_secs(5),
            "{:?} {:?}",
            kept.state,
            kept.records
        );
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
}

#[tokio::test]
async fn a_run_waits_for_an_approval_and_is_sent() {
    let setting = setting();
    let run = setting.begin(plan_of(
        vec![agent("Write"), approval("Look"), agent("Ship")],
        "start>write write>look look>ship",
        None,
    ));
    run.go();
    let kept = until(&run, |kept| kept.state == RunState::Waiting).await;
    assert_eq!((kept.task.as_str(), kept.records.len()), ("Build it", 2));
    assert!(run.decide("write", 1, true, "").is_err());
    run.decide("look", 1, true, " Good ").unwrap();
    let kept = until(&run, |kept| kept.state == RunState::Done).await;
    assert_eq!(*lock(&setting.worker.jobs), ["write1", "ship1"]);
    assert_eq!(kept.records[1].result, "Good");
    assert!(run.decide("look", 1, true, "").is_err() && run.resume().is_err());

    let (shown, draft) = (kept.shown(), kept.draft());
    assert_eq!(
        (&shown["state"], &shown["unsent"], &shown["user"]),
        (&"done".into(), &true.into(), &"Ada".into())
    );
    assert_eq!(
        (&draft["workflow_version"], &draft["revision"]),
        (&3.into(), &kept.revision.into())
    );
    // An answer for an older state does not end it.
    let file = setting.home.path().join(format!("runs/{}.json", run.id));
    run.sent(kept.revision - 1);
    assert!(file.exists());
    run.sent(kept.revision);
    assert!(!file.exists() && run.kept().sent == kept.revision);
}

#[test]
fn an_activity_keeps_the_last_tool_calls() {
    let mut activity = Activity::default();
    for number in 0..40 {
        let update =
            serde_json::json!({"sessionUpdate": "tool_call", "title": format!("tool {number}")});
        activity.hear(&AgentEvent::Update { update });
    }
    let shown = serde_json::to_value(&activity).unwrap();
    assert_eq!(shown["tool"], "tool 39");
    let tools = shown["tools"].as_array().unwrap();
    assert_eq!((tools.len(), &tools[0]), (30, &"tool 10".into()));
}

#[tokio::test]
async fn a_run_pauses_and_goes_on() {
    let setting = setting();
    let run = setting.begin(plan_of(
        vec![agent("Slow"), agent("Next")],
        "start>slow slow>next",
        None,
    ));
    run.go();
    until(&run, |kept| !kept.records.is_empty()).await;
    assert!(setting.runs.needs(&setting.home.path().join("app")));
    assert!(run.resume().is_err());
    // Only then the window has a reason to stay when the user closes it.
    assert!(setting.runs.are_working());
    run.pause().await.unwrap();
    assert!(!setting.runs.are_working());
    let kept = run.kept();
    assert_eq!(
        (kept.state, kept.records[0].state),
        (RunState::Paused, RecordState::Running)
    );
    run.resume().unwrap();
    until(&run, |kept| kept.state == RunState::Done).await;
    assert_eq!(*lock(&setting.worker.jobs), ["slow1", "slow1", "next1"]);
    assert!(!setting.runs.needs(&setting.home.path().join("app")));
}

#[tokio::test]
async fn a_run_survives_the_end_of_the_app() {
    let setting = setting();
    let run = setting.begin(plan_of(
        vec![agent("First"), agent("Slow")],
        "start>first first>slow",
        None,
    ));
    run.go();
    until(&run, |kept| kept.records.len() == 2).await;

    // Another window leaves it alone as long as this one has it.
    let other = Runs::new(setting.worker.clone());
    other.open(setting.home.path());
    assert!(other.all().is_empty());

    // As if the app had ended without a word.
    let file = setting.home.path().join(format!("runs/{}.json", run.id));
    let copy = tempfile::tempdir().unwrap();
    fs::create_dir(copy.path().join("runs")).unwrap();
    fs::copy(
        &file,
        copy.path().join("runs").join(file.file_name().unwrap()),
    )
    .unwrap();
    fs::write(copy.path().join("runs/broken.json"), "{").unwrap();
    let later = Runs::new(setting.worker.clone());
    later.open(copy.path());
    let run = later.get(run.id).unwrap();
    assert_eq!(run.kept().state, RunState::Paused);
    run.resume().unwrap();
    until(&run, |kept| kept.state == RunState::Done).await;
    assert_eq!(*lock(&setting.worker.jobs), ["first1", "slow1", "slow1"]);
}

#[tokio::test]
async fn a_failed_step_runs_again_and_a_cancelled_run_does_not() {
    let setting = setting();
    let run = setting.begin(plan_of(
        vec![agent("Bad"), agent("Slow")],
        "start>bad bad>slow",
        None,
    ));
    run.go();
    let kept = until(&run, |kept| kept.state == RunState::Failed).await;
    assert_eq!(kept.records[0].message, "it broke");
    run.resume().unwrap();
    until(&run, |kept| kept.records.len() == 2).await;
    run.cancel().await.unwrap();
    assert_eq!(run.kept().state, RunState::Cancelled);
    assert!(run.resume().is_err() && run.pause().await.is_err());
}

#[tokio::test]
async fn a_run_in_a_worktree_of_its_own() {
    let setting = setting();
    let app = setting.home.path().join("app");
    let start = || Start {
        own_worktree: true,
        ..setting.start()
    };
    let plan = plan_of(vec![agent("A")], "start>a", None);
    assert!(
        setting
            .runs
            .begin(start(), plan.clone(), PROJECT, me())
            .is_err()
    );
    for args in [
        &["init", "--quiet"][..],
        &[
            "-c",
            "user.name=T",
            "-c",
            "user.email=t@example.com",
            "commit",
            "--quiet",
            "--allow-empty",
            "-m",
            "Begin",
        ],
    ] {
        worktrees::git(&app, args).unwrap();
    }
    let kept = setting
        .runs
        .begin(start(), plan, PROJECT, me())
        .unwrap()
        .kept();
    assert!(kept.folder.is_dir() && kept.folder != app);
    assert_eq!(kept.worktree.as_deref(), Some(kept.folder.as_path()));
}

fn server(command: &str) -> McpServer {
    let transport = Transport::Program {
        command: command.into(),
        args: vec![],
        env: vec!["KEY".into(), "TOKEN".into()],
    };
    McpServer {
        name: "tool".into(),
        transport,
    }
}

#[test]
fn servers_run_only_as_the_user_has_allowed_them() {
    let setting = setting();
    let plan = |command| plan_of(vec![agent("A")], "start>a", Some(server(command)));
    let error = setting
        .runs
        .begin(setting.start(), plan("npx"), PROJECT, me())
        .err()
        .unwrap();
    assert!(
        error
            .to_string()
            .contains("not allowed the MCP server `tool`"),
        "{error}"
    );
    // Something else than what would run.
    let start = Start {
        allowed: vec![server("other")],
        ..setting.start()
    };
    assert!(
        setting
            .runs
            .begin(start, plan("npx"), PROJECT, me())
            .is_err()
    );
    let start = Start {
        allowed: vec![server("npx")],
        ..setting.start()
    };
    setting
        .runs
        .begin(start, plan("npx"), PROJECT, me())
        .unwrap();
    // It is remembered, until the definition changes.
    setting
        .runs
        .begin(setting.start(), plan("npx"), PROJECT, me())
        .unwrap();
    assert!(
        setting
            .runs
            .begin(setting.start(), plan("npx2"), PROJECT, me())
            .is_err()
    );

    let allowed = load_allowed(&setting.runs.dirs().unwrap().allowed).unwrap();
    let shown = prepared(&plan("npx"), 3, &allowed, |name| name == "KEY");
    assert_eq!(shown.servers.len(), 1);
    assert!(shown.servers[0].allowed && shown.servers[0].missing == ["TOKEN"]);
    assert_eq!((shown.problem, shown.models.len()), (None, 1));
    assert!(shown.changes_project.is_empty());
}

#[tokio::test]
async fn the_user_hears_which_agents_may_change_the_project() {
    let setting = setting();
    let mut plan = plan_of(vec![agent("Plan")], "start>plan", None);
    let access = |plan: &mut Plan, access| {
        let agent = plan.agents.values_mut().next().unwrap();
        agent.definition.project = access;
        agent.clone()
    };
    let reader = access(&mut plan, ProjectAccess::Read);
    assert!(
        prepared(&plan, 1, &BTreeSet::new(), |_| true)
            .changes_project
            .is_empty()
    );
    let mut writer = access(&mut plan, ProjectAccess::Write);
    assert_eq!(
        prepared(&plan, 1, &BTreeSet::new(), |_| true)
            .changes_project
            .len(),
        1
    );

    // Nothing is asked for before an agent works, and without access not even then.
    let mut kept = setting.begin(plan).kept();
    assert_eq!(kept.project, Some(PROJECT));
    assert!(
        project_of(
            &kept,
            &Named {
                name: "X".into(),
                definition: Agent::default()
            },
            false
        )
        .await
        .unwrap()
        .is_none()
    );
    // A run of an earlier version.
    kept.project = None;
    let error = project_of(&kept, &reader, false).await.err().unwrap();
    assert!(error.to_string().contains("before its agents"), "{error}");
    let transport = Transport::Http {
        url: "https://x.example".into(),
        token_env: None,
    };
    writer.definition.servers = vec![McpServer {
        name: "project".into(),
        transport,
    }];
    let error = project_of(&kept, &writer, false).await.err().unwrap();
    assert!(
        error.to_string().contains("has the name `project`"),
        "{error}"
    );
}

#[test]
fn a_plan_has_only_what_is_used() {
    let (inner, unused) = (Uuid::from_u128(11), Uuid::from_u128(12));
    let nested = StepKind::Workflow {
        workflow: Some(inner),
        task: String::new(),
    };
    let workflow = |id: Uuid, kind: StepKind| {
        let definition = Workflow {
            steps: vec![Step { kind, ..agent("A") }],
            ..Workflow::default()
        };
        serde_json::json!({"id": id, "name": "W", "definition": definition, "version": 4, "author": "Ada"})
    };
    let used = agent("A").kind;
    let agents = [AGENT, unused]
        .map(|id| serde_json::json!({"id": id, "name": "W", "definition": {}, "version": 1}));
    let workflows = [
        workflow(MAIN, nested),
        workflow(inner, used.clone()),
        workflow(unused, used),
    ];
    let all =
        serde_json::json!({"project": {}, "work": true, "agents": agents, "workflows": workflows});
    let (plan, version) = plan(serde_json::from_value(all).unwrap(), MAIN).unwrap();
    assert_eq!(version, 4);
    assert_eq!(
        plan.workflows.keys().collect::<HashSet<_>>(),
        HashSet::from([&MAIN, &inner])
    );
    assert_eq!(plan.agents.keys().collect::<Vec<_>>(), [&AGENT]);
}

#[tokio::test]
async fn messages_to_an_agent_stay_until_its_step_is_done() {
    let setting = setting();
    let run = setting.begin(plan_of(vec![agent("Bad")], "start>bad", None));
    let mut kept = run.kept();
    kept.id = Uuid::new_v4();
    kept.notes = HashMap::from([("bad 1".into(), vec!["Use tabs".into()])]);
    let home = tempfile::tempdir().unwrap();
    let base = home.path().join("worktrees");
    let worker = Arc::new(Fake::default());
    let run = Run::open(home.path(), base, kept, worker, Arc::new(|_| {}));
    let run = run.unwrap().unwrap();
    assert!(run.write("bad", 1, "Nobody works yet", false).is_err());
    run.go();
    let kept = until(&run, |kept| kept.state == RunState::Failed).await;
    assert_eq!(kept.notes["bad 1"], ["Use tabs"]);
    run.resume().unwrap();
    let kept = until(&run, |kept| kept.state == RunState::Done).await;
    assert!(kept.notes.is_empty());
}

use super::engine::*;
use persuader_workflows::{
    Agent, Decider, Line, Outcome, Record, RecordState, Rule, RunState, Step, StepKind, Workflow,
};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use uuid::Uuid;

const AGENT: Uuid = Uuid::from_u128(1);
const MAIN: Uuid = Uuid::from_u128(10);
const INNER: Uuid = Uuid::from_u128(11);

type Answers = Box<dyn Fn(&Job) -> Result<String, String> + Send + Sync>;

/// Agents that answer as the test says, and the records as the app keeps them.
struct Fake {
    records: Mutex<Vec<Record>>,
    jobs: Mutex<Vec<Job>>,
    answers: Answers,
}

impl Host for Fake {
    fn record(&self, step: &str, round: u32) -> Option<Record> {
        let records = self.records.lock().unwrap();
        records
            .iter()
            .find(|record| record.step == step && record.round == round)
            .cloned()
    }

    fn keep(&self, record: Record) {
        let mut records = self.records.lock().unwrap();
        match records
            .iter_mut()
            .find(|old| old.step == record.step && old.round == record.round)
        {
            Some(old) => *old = record,
            None => records.push(record),
        }
    }

    fn work(
        &self,
        job: Job,
    ) -> std::pin::Pin<Box<dyn Future<Output = Result<Answer, String>> + Send>> {
        let answer = (self.answers)(&job);
        self.jobs.lock().unwrap().push(job);
        Box::pin(async move {
            tokio::task::yield_now().await;
            Ok(Answer {
                text: answer?,
                model: Some("m".into()),
                tokens: Some(5),
                cost: Some(0.5),
            })
        })
    }
}

impl Fake {
    fn new(answers: impl Fn(&Job) -> Result<String, String> + Send + Sync + 'static) -> Arc<Self> {
        let answers = Box::new(answers);
        Arc::new(Self {
            records: Mutex::default(),
            jobs: Mutex::default(),
            answers,
        })
    }

    /// Every agent answers with the name of its step and the round.
    fn telling() -> Arc<Self> {
        Self::new(|job| Ok(format!("{} {}", job.name, job.round)))
    }

    /// Steps that worked, as `a1`, in order.
    fn worked(&self) -> Vec<String> {
        let jobs = self.jobs.lock().unwrap();
        jobs.iter()
            .map(|job| format!("{}{}", job.step, job.round))
            .collect()
    }

    fn prompt(&self, step: &str, round: u32) -> String {
        let jobs = self.jobs.lock().unwrap();
        jobs.iter()
            .find(|job| job.step == step && job.round == round)
            .unwrap()
            .prompt
            .clone()
    }

    fn at(&self, step: &str, round: u32) -> Record {
        self.record(step, round)
            .unwrap_or_else(|| panic!("{step} has no round {round}"))
    }

    fn decide(&self, plan: &Plan, step: &str, round: u32, approved: bool, note: &str) {
        let (workflow, found) = plan.at(step).unwrap();
        let mut record = self.at(step, round);
        record.state = RecordState::Done;
        record.ways = Some(ways_of(workflow, &found.id, approved));
        record.result = note.into();
        self.keep(record);
    }
}

fn step(id: &str, kind: StepKind) -> Step {
    Step {
        id: id.into(),
        name: id.to_uppercase(),
        x: 0.0,
        y: 0.0,
        kind,
    }
}

fn agent(id: &str) -> Step {
    task(id, "Work.")
}

fn task(id: &str, task: &str) -> Step {
    step(
        id,
        StepKind::Agent {
            agent: Some(AGENT),
            task: task.into(),
            retry: false,
        },
    )
}

/// `a>b` for a line from `a` to `b`, with the id `a>b`.
fn flow(steps: Vec<Step>, lines: &str) -> Workflow {
    let line = |text: &str| {
        let (from, to) = text.split_once('>').unwrap();
        Line {
            id: text.into(),
            from: from.into(),
            to: to.into(),
            name: String::new(),
            rule: None,
            outcome: None,
        }
    };
    Workflow {
        steps,
        lines: lines.split(' ').map(line).collect(),
        ..Workflow::default()
    }
}

fn change<'a>(workflow: &'a mut Workflow, line: &str) -> &'a mut Line {
    workflow
        .lines
        .iter_mut()
        .find(|other| other.id == line)
        .unwrap()
}

fn plan(workflows: Vec<Workflow>) -> Arc<Plan> {
    let ids = [MAIN, INNER];
    let named = |definition| Named {
        name: "Test".into(),
        definition,
    };
    let role = Agent {
        role: "You are careful.".into(),
        ..Agent::default()
    };
    let plan = Plan {
        root: MAIN,
        workflows: ids
            .into_iter()
            .zip(workflows.into_iter().map(named))
            .collect(),
        agents: HashMap::from([(
            AGENT,
            Named {
                name: "Worker".into(),
                definition: role,
            },
        )]),
    };
    plan.check().unwrap();
    Arc::new(plan)
}

async fn go(host: &Arc<Fake>, plan: &Arc<Plan>) -> RunState {
    walk(host.clone(), plan.clone(), "Build it".into())
        .await
        .unwrap()
}

#[tokio::test]
async fn branches_of_different_length_meet_once() {
    let steps = ["a", "b", "c", "d", "e"].map(agent).to_vec();
    let plan = plan(vec![flow(steps, "start>a a>b b>c c>e a>d d>e")]);
    let host = Fake::telling();
    assert_eq!(go(&host, &plan).await, RunState::Done);
    assert_eq!(host.worked(), ["a1", "b1", "d1", "c1", "e1"]);
    let prompt = host.prompt("e", 1);
    assert!(prompt.contains("## C\n\nC 1\n\n## D\n\nD 1"), "{prompt}");
    let first = host.prompt("a", 1);
    assert!(
        first.starts_with("You are careful.\n\n# Task\n\nWork."),
        "{first}"
    );
    assert!(
        first.contains("Build it") && first.contains("handed on"),
        "{first}"
    );
    assert!(
        !prompt.contains("Build it") && !prompt.contains("handed on"),
        "{prompt}"
    );
    let record = host.at("e", 1);
    assert_eq!(
        (record.model.as_deref(), record.tokens, record.cost),
        (Some("m"), Some(5), Some(0.5))
    );
}

#[tokio::test]
async fn texts_name_results() {
    let steps = vec![
        task("a", "Plan {{input}}"),
        agent("b"),
        task("c", "Use {{ a }} and {{B}}, not {{c}}"),
    ];
    let plan = plan(vec![flow(steps, "start>a a>b b>c")]);
    let host = Fake::telling();
    go(&host, &plan).await;
    let prompt = host.prompt("c", 1);
    assert!(
        prompt.ends_with("# Task\n\nUse A 1 and B 1, not (no result yet)"),
        "{prompt}"
    );
    assert_eq!(host.prompt("a", 1).matches("Build it").count(), 1);
}

fn review_loop(rounds: u32) -> Workflow {
    let rules = StepKind::Decision {
        by: Decider::Rules,
        agent: None,
        task: String::new(),
    };
    let steps = vec![
        agent("write"),
        agent("test"),
        step("ok", rules),
        agent("end"),
    ];
    let mut workflow = flow(steps, "start>write write>test test>ok ok>end ok>write");
    let rule = Rule::Contains {
        text: "passed".into(),
        step: None,
    };
    change(&mut workflow, "ok>end").rule = Some(rule);
    workflow.max_rounds = rounds;
    workflow
}

#[tokio::test]
async fn a_loop_ends_when_the_rule_fits() {
    let plan = plan(vec![review_loop(5)]);
    let host = Fake::new(|job| {
        Ok(if job.step == "test" && job.round == 3 {
            "All PASSED"
        } else {
            "two failed"
        }
        .to_owned())
    });
    assert_eq!(go(&host, &plan).await, RunState::Done);
    assert_eq!(
        host.worked(),
        [
            "write1", "test1", "write2", "test2", "write3", "test3", "end1"
        ]
    );
    assert_eq!(host.at("ok", 1).ways, Some(vec!["ok>write".to_owned()]));
    // What was decided on is handed on, not the decision.
    assert!(host.prompt("write", 2).contains("## TEST\n\ntwo failed"));
    // Everything is done: nobody works again.
    assert_eq!(go(&host, &plan).await, RunState::Done);
    assert_eq!(host.worked().len(), 7);
}

#[tokio::test]
async fn a_loop_has_an_end() {
    let plan = plan(vec![review_loop(2)]);
    let host = Fake::new(|_| Ok("failed".into()));
    assert_eq!(go(&host, &plan).await, RunState::Failed);
    let record = host.at("write", 3);
    assert_eq!(record.state, RecordState::Failed);
    assert!(record.message.contains("2 times"), "{}", record.message);
}

#[tokio::test]
async fn an_agent_decides() {
    let decision = StepKind::Decision {
        by: Decider::Agent,
        agent: Some(AGENT),
        task: "Is it good?".into(),
    };
    let mut workflow = flow(
        vec![step("ask", decision), agent("x"), agent("y")],
        "start>ask ask>x ask>y",
    );
    change(&mut workflow, "ask>x").name = "Good".into();
    change(&mut workflow, "ask>y").name = "Not good".into();
    let plan = plan(vec![workflow]);
    let first = Arc::new(Mutex::new(true));
    let host = Fake::new(move |job| {
        let forgets = job.step == "ask" && std::mem::take(&mut *first.lock().unwrap());
        Ok(if forgets {
            "Hm."
        } else {
            "Bad style.\n\n**DECISION: Not good**\n"
        }
        .to_owned())
    });
    assert_eq!(go(&host, &plan).await, RunState::Done);
    assert_eq!(host.worked(), ["ask1", "ask1", "y1"]);
    assert!(
        host.prompt("ask", 1)
            .ends_with("exactly one of:\n- Good\n- Not good")
    );
    assert_eq!(host.at("ask", 1).tokens, Some(10));

    let host = Fake::new(|_| Ok("DECISION: maybe".into()));
    assert_eq!(go(&host, &plan).await, RunState::Failed);
}

fn with_approval() -> Workflow {
    let approval = StepKind::Approval {
        task: "Is {{Write}} fine?".into(),
    };
    let steps = vec![
        agent("write"),
        step("look", approval),
        agent("ship"),
        agent("side"),
        agent("last"),
    ];
    let mut workflow = flow(
        steps,
        "start>write write>look look>ship look>write start>side side>last ship>last",
    );
    change(&mut workflow, "look>write").outcome = Some(Outcome::Returned);
    workflow
}

#[tokio::test]
async fn an_approval_waits_and_others_go_on() {
    let plan = plan(vec![with_approval()]);
    let host = Fake::telling();
    assert_eq!(go(&host, &plan).await, RunState::Waiting);
    // Who can also be sent back to waits for a moment for the others.
    assert_eq!(host.worked(), ["side1", "write1"]);
    let record = host.at("look", 1);
    assert_eq!(
        (record.state, record.message.as_str()),
        (RecordState::Waiting, "Is WRITE 1 fine?")
    );

    host.decide(&plan, "look", 1, false, "Shorter, please");
    assert_eq!(go(&host, &plan).await, RunState::Waiting);
    let prompt = host.prompt("write", 2);
    assert!(
        prompt.contains("## WRITE\n\nWRITE 1\n\n## LOOK\n\nShorter, please"),
        "{prompt}"
    );

    host.decide(&plan, "look", 2, true, "");
    assert_eq!(go(&host, &plan).await, RunState::Done);
    assert_eq!(
        host.worked(),
        ["side1", "write1", "write2", "ship1", "last1"]
    );
    assert!(host.prompt("ship", 1).contains("## WRITE\n\nWRITE 2"));
}

#[tokio::test]
async fn a_failed_step_does_not_stop_others_and_can_run_again() {
    let retried = StepKind::Agent {
        agent: Some(AGENT),
        task: "Try".into(),
        retry: true,
    };
    let steps = vec![
        step("bad", retried),
        agent("after"),
        agent("good"),
        agent("more"),
    ];
    let plan = plan(vec![flow(
        steps,
        "start>bad bad>after start>good good>more",
    )]);
    let broken = Arc::new(Mutex::new(true));
    let is_broken = Arc::clone(&broken);
    let host = Fake::new(
        move |job| match job.step == "bad" && *is_broken.lock().unwrap() {
            true => Err("no answer".into()),
            false => Ok("fine".into()),
        },
    );
    assert_eq!(go(&host, &plan).await, RunState::Failed);
    assert_eq!(host.worked(), ["bad1", "good1", "bad1", "more1"]);
    assert_eq!(host.at("bad", 1).message, "no answer");
    // It stays failed until somebody wants it to go on.
    assert_eq!(go(&host, &plan).await, RunState::Failed);
    assert_eq!(host.worked().len(), 4);

    *broken.lock().unwrap() = false;
    host.records
        .lock()
        .unwrap()
        .retain(|record| record.state != RecordState::Failed);
    assert_eq!(go(&host, &plan).await, RunState::Done);
    assert_eq!(host.worked()[4..], ["bad1", "after1"]);
}

#[tokio::test]
async fn a_workflow_inside_of_another() {
    let inner = StepKind::Workflow {
        workflow: Some(INNER),
        task: "Do {{A}}".into(),
    };
    let outer = flow(
        vec![agent("a"), step("sub", inner), agent("z")],
        "start>a a>sub sub>z",
    );
    let approval = StepKind::Approval {
        task: String::new(),
    };
    let steps = vec![
        task("p", "{{input}}"),
        step("look", approval),
        agent("q"),
        agent("r"),
    ];
    let plan = plan(vec![outer, flow(steps, "start>p p>look look>q look>r")]);
    let host = Fake::telling();
    assert_eq!(go(&host, &plan).await, RunState::Waiting);
    assert!(host.prompt("sub:1/p", 1).contains("# Task\n\nDo A 1"));
    assert_eq!(host.at("sub", 1).state, RecordState::Running);

    host.decide(&plan, "sub:1/look", 1, true, "Go");
    assert_eq!(go(&host, &plan).await, RunState::Done);
    assert_eq!(
        host.worked(),
        ["a1", "sub:1/p1", "sub:1/q1", "sub:1/r1", "z1"]
    );
    assert_eq!(host.at("sub", 1).result, "## Q\n\nQ 1\n\n## R\n\nR 1");
}

#[test]
fn a_plan_that_cannot_run() {
    let itself = |id| StepKind::Workflow {
        workflow: Some(id),
        task: String::new(),
    };
    let named = |definition| Named {
        name: "Loop".into(),
        definition,
    };
    let mut plan = Plan {
        root: MAIN,
        workflows: HashMap::from([(MAIN, named(flow(vec![step("a", itself(MAIN))], "start>a")))]),
        agents: HashMap::new(),
    };
    assert!(
        plan.check()
            .unwrap_err()
            .to_string()
            .contains("inside of itself")
    );
    plan.workflows
        .insert(MAIN, named(flow(vec![agent("a")], "start>a")));
    assert_eq!(plan.check().unwrap_err().to_string(), "an agent is missing");
    plan.workflows
        .insert(MAIN, named(flow(vec![task("a", "{{b}}")], "start>a")));
    assert_eq!(
        plan.check().unwrap_err().to_string(),
        "workflow `Loop`, step `A`: The text names a step that does not exist."
    );
}

//! Walks through a workflow: which step runs when, with which text, and where it goes on.
//!
//! adk-graph moves along the lines: it runs branches at the same time and waits at a join. Its own way to stop and go
//! on is not used, because what a run has done is kept in persuader's own format, as [`Record`]s. Instead a run always
//! goes from the start, and a step whose record is done answers with it at once. So a run can go on after days, with
//! another version of adk-graph, and on what the server shows.
//!
//! A step that waits for a person or failed does not end the run, others may still work. It hands a mark along its
//! lines, and a step with the mark does not run. The run ends when nobody can go on.

use adk_graph::{DeferredNodeConfig, END, ExecutionConfig, NodeOutput, START, State, StateGraph};
use anyhow::{Context, Result, anyhow};
use persuader_workflows::{
    Agent, Decider, INPUT, Line, Outcome, Record, RecordState, RunState, Step, StepKind, Workflow,
    contains_itself, fill, placeholders, shorten,
};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::future::Future;
use std::pin::Pin;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use uuid::Uuid;

/// Workflows inside of others inside of others.
const MAX_DEPTH: usize = 10;

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Named<T> {
    pub name: String,
    pub definition: T,
}

/// All that a run needs, as it was when it began: later changes on the server do not reach it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Plan {
    /// The one that runs.
    pub root: Uuid,
    /// It and those inside of it.
    pub workflows: HashMap<Uuid, Named<Workflow>>,
    pub agents: HashMap<Uuid, Named<Agent>>,
}

impl Plan {
    fn workflow(&self, id: Uuid) -> Result<&Workflow> {
        let found = self.workflows.get(&id);
        Ok(&found.context("a workflow is missing")?.definition)
    }

    /// The step of a record, and the workflow it belongs to.
    pub fn at(&self, path: &str) -> Option<(&Workflow, &Step)> {
        let mut workflow = self.workflow(self.root).ok()?;
        let mut parts = path.split('/').peekable();
        loop {
            let part = parts.next()?;
            if parts.peek().is_none() {
                return Some((workflow, workflow.step(part)?));
            }
            // `<step>:<round>`
            let step = workflow.step(part.rsplit_once(':')?.0)?;
            let StepKind::Workflow {
                workflow: Some(inner),
                ..
            } = step.kind
            else {
                return None;
            };
            workflow = self.workflow(inner).ok()?;
        }
    }

    /// Why it cannot run, in words. Whoever starts it has seen the gaps in the drawing already.
    pub fn check(&self) -> Result<()> {
        let uses = self
            .workflows
            .iter()
            .map(|(id, it)| (*id, it.definition.workflows()))
            .collect();
        for (id, Named { name, definition }) in &self.workflows {
            if let Some(problem) = definition
                .faults()
                .into_iter()
                .chain(definition.gaps())
                .next()
            {
                let step = definition
                    .step(&problem.at)
                    .map(|step| format!(", step `{}`", step.name));
                return Err(anyhow!(
                    "workflow `{name}`{}: {}",
                    step.unwrap_or_default(),
                    problem.code.message()
                ));
            }
            if contains_itself(*id, &uses) {
                return Err(anyhow!("the workflow `{name}` would run inside of itself"));
            }
            for inner in definition.workflows() {
                self.workflow(inner)?;
            }
            for agent in definition.agents() {
                self.agents.get(&agent).context("an agent is missing")?;
            }
        }
        self.workflow(self.root)?;
        Ok(())
    }
}

/// What an agent shall do.
#[derive(Debug, Clone, PartialEq)]
pub struct Job {
    /// As in [`Record::step`].
    pub step: String,
    pub round: u32,
    /// The name of the step.
    pub name: String,
    pub agent: Uuid,
    /// Only answers, whatever the agent may do elsewhere.
    pub decides: bool,
    pub prompt: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Answer {
    pub text: String,
    pub model: Option<String>,
    pub tokens: Option<u64>,
    pub cost: Option<f64>,
}

pub type Boxed<T> = Pin<Box<dyn Future<Output = T> + Send>>;

/// What the engine needs from around it.
pub trait Host: Send + Sync + 'static {
    /// What is known of a step in a round.
    fn record(&self, step: &str, round: u32) -> Option<Record>;
    /// Keeps a record in place of the one before of the same step and round.
    fn keep(&self, record: Record);
    /// Lets an agent work. Dropping the future does not stop the agent.
    fn work(&self, job: Job) -> Boxed<Result<Answer, String>>;
}

/// The lines along which an approval goes on.
pub fn ways_of(workflow: &Workflow, step: &str, approved: bool) -> Vec<String> {
    let returned = |line: &&Line| line.outcome == Some(Outcome::Returned);
    let lines = workflow
        .lines_from(step)
        .filter(|line| returned(line) != approved);
    lines.map(|line| line.id.clone()).collect()
}

/// Goes through the workflow as far as possible. The state says why it ended there.
pub async fn walk(host: Arc<dyn Host>, plan: Arc<Plan>, input: String) -> Result<RunState> {
    let root = plan.root;
    Ok(walk_one(host, plan, root, String::new(), input)
        .await?
        .state)
}

struct End {
    state: RunState,
    /// What the last steps have said.
    result: String,
}

/// A text on its way along a line.
#[derive(Debug, Clone)]
struct Item {
    /// The step it comes from.
    from: String,
    name: String,
    text: String,
}

/// What has happened in this walk.
#[derive(Default)]
struct Seen {
    rounds: HashMap<String, u32>,
    /// By step, with the place of the line they came along.
    arrived: HashMap<String, Vec<(usize, Item)>>,
    /// The last result of each step.
    results: HashMap<String, String>,
    /// Steps that cannot run because of what is before them.
    marked: HashSet<String>,
    /// Steps that have handed on the mark.
    handed_on: HashSet<String>,
    /// What came out where no line leads on.
    ends: HashMap<String, Vec<Item>>,
    waiting: bool,
    failed: bool,
}

struct Walk {
    host: Arc<dyn Host>,
    plan: Arc<Plan>,
    workflow: Workflow,
    /// In front of the ids of its steps: empty, or as in `build:1/`.
    path: String,
    input: String,
    seen: Mutex<Seen>,
}

/// How a step ended.
enum Outgoing {
    /// `ways`: along these lines only.
    On {
        result: Option<String>,
        ways: Option<Vec<String>>,
        items: Vec<Item>,
    },
    Waits,
    Fails,
}

fn walk_one(
    host: Arc<dyn Host>,
    plan: Arc<Plan>,
    id: Uuid,
    path: String,
    input: String,
) -> Boxed<Result<End>> {
    Box::pin(async move {
        anyhow::ensure!(
            path.matches('/').count() < MAX_DEPTH,
            "too many workflows are inside of each other"
        );
        let workflow = plan.workflow(id)?.clone();
        let steps: Vec<String> = workflow.steps.iter().map(|step| step.id.clone()).collect();
        let lines = workflow.lines.clone();
        // Each step alone in its own turn, all rounds, and the marks behind the last one.
        let turns = (steps.len() + 2) * (workflow.max_rounds as usize + 3);
        let walk = Arc::new(Walk {
            host,
            plan,
            workflow,
            path,
            input,
            seen: Mutex::default(),
        });

        let mut graph = StateGraph::with_channels(&[]);
        for step in &steps {
            let (walk, id) = (Arc::clone(&walk), step.clone());
            graph = graph.add_node_fn(&node(step), move |_| {
                let (walk, id) = (Arc::clone(&walk), id.clone());
                async move {
                    let next: Vec<String> =
                        walk.visit(&id).await.iter().map(|id| node(id)).collect();
                    let output = NodeOutput::new();
                    Ok(match next.is_empty() {
                        true => output.with_goto([END.to_owned()]),
                        false => output.with_goto(next),
                    })
                }
            });
            if lines.iter().filter(|line| line.to == *step).count() > 1 {
                graph = graph.mark_deferred(&node(step), DeferredNodeConfig::default());
            }
        }
        for line in &lines {
            let to = node(&line.to);
            graph = match line.from == persuader_workflows::START {
                true => graph.add_edge(START, &to),
                false => graph.add_edge(&node(&line.from), &to),
            };
        }
        // Where nothing follows, the graph still wants to know its end.
        for step in steps
            .iter()
            .filter(|step| !lines.iter().any(|line| line.from == **step))
        {
            graph = graph.add_edge(&node(step), END);
        }
        let config = ExecutionConfig::new("run").with_recursion_limit(turns);
        graph.compile()?.invoke(State::new(), config).await?;

        let seen = lock(&walk.seen);
        let state = match (seen.failed, seen.waiting) {
            (true, _) => RunState::Failed,
            (_, true) => RunState::Waiting,
            _ => RunState::Done,
        };
        let ends: Vec<Item> = steps
            .iter()
            .filter_map(|step| seen.ends.get(step))
            .flatten()
            .cloned()
            .collect();
        Ok(End {
            state,
            result: join(&ends),
        })
    })
}

/// The ids come from others and must not mean anything to the graph.
fn node(step: &str) -> String {
    format!("step {step}")
}

/// One text alone, several with the names of their steps.
fn join(items: &[Item]) -> String {
    match items {
        [Item { text, .. }] => text.clone(),
        _ => sections(items),
    }
}

fn sections(items: &[Item]) -> String {
    let parts = items
        .iter()
        .map(|Item { name, text, .. }| format!("## {name}\n\n{}", text.trim()));
    parts.collect::<Vec<_>>().join("\n\n")
}

impl Walk {
    /// Runs a step or answers with what it has done already. Returns the steps that come next.
    async fn visit(&self, id: &str) -> Vec<String> {
        let Some(step) = self.workflow.step(id) else {
            return vec![];
        };
        let (round, items) = {
            let mut seen = lock(&self.seen);
            if seen.marked.contains(id) {
                return self.mark(&mut seen, id);
            }
            let round = seen.rounds.entry(id.to_owned()).or_default();
            *round += 1;
            let round = *round;
            let mut arrived = seen.arrived.remove(id).unwrap_or_default();
            arrived.sort_by_key(|(line, _)| *line);
            (
                round,
                arrived
                    .into_iter()
                    .map(|(_, item)| item)
                    .collect::<Vec<_>>(),
            )
        };
        let outgoing = self.run(step, round, items).await;
        let mut seen = lock(&self.seen);
        let (result, ways, items) = match outgoing {
            Outgoing::On {
                result,
                ways,
                items,
            } => (result, ways, items),
            Outgoing::Waits => {
                seen.waiting = true;
                return self.mark(&mut seen, id);
            }
            Outgoing::Fails => {
                seen.failed = true;
                return self.mark(&mut seen, id);
            }
        };
        if let Some(result) = result {
            seen.results.insert(id.to_owned(), result);
        }
        let mut next = Vec::new();
        for (place, line) in self.workflow.lines.iter().enumerate() {
            if line.from != id || ways.as_ref().is_some_and(|ways| !ways.contains(&line.id)) {
                continue;
            }
            let arrived = seen.arrived.entry(line.to.clone()).or_default();
            arrived.extend(items.iter().map(|item| (place, item.clone())));
            next.push(line.to.clone());
        }
        if next.is_empty() {
            seen.ends.insert(id.to_owned(), items);
        }
        next
    }

    fn mark(&self, seen: &mut Seen, id: &str) -> Vec<String> {
        if !seen.handed_on.insert(id.to_owned()) {
            return vec![];
        }
        let next: Vec<String> = self
            .workflow
            .lines_from(id)
            .map(|line| line.to.clone())
            .collect();
        seen.marked.extend(next.iter().cloned());
        next
    }

    async fn run(&self, step: &Step, round: u32, items: Vec<Item>) -> Outgoing {
        let path = format!("{}{}", self.path, step.id);
        let known = self.host.record(&path, round);
        let is_workflow = matches!(step.kind, StepKind::Workflow { .. });
        match &known {
            Some(record) if record.state == RecordState::Done => {
                return self.replay(step, record, items);
            }
            Some(record) if record.state == RecordState::Waiting => return Outgoing::Waits,
            // Inside of a workflow others may be able to go on.
            Some(record) if record.state == RecordState::Failed && !is_workflow => {
                return Outgoing::Fails;
            }
            _ => {}
        }
        let mut record = Record {
            step: path,
            round,
            name: step.name.clone(),
            state: RecordState::Running,
            result: String::new(),
            ways: None,
            message: String::new(),
            model: None,
            tokens: None,
            cost: None,
            started_at: known.map_or_else(now, |record| record.started_at),
            finished_at: None,
        };
        if round > self.workflow.max_rounds {
            let rounds = self.workflow.max_rounds;
            return self.fail(
                record,
                format!(
                    "the step has run {rounds} times already, which is the limit of the workflow"
                ),
            );
        }
        match &step.kind {
            StepKind::Approval { task } => {
                record.state = RecordState::Waiting;
                record.message = shorten(self.fill(task));
                self.host.keep(record);
                Outgoing::Waits
            }
            StepKind::Decision {
                by: Decider::Rules, ..
            } => {
                let incoming = items
                    .iter()
                    .map(|item| item.text.as_str())
                    .collect::<Vec<_>>()
                    .join("\n\n");
                let way = {
                    let seen = lock(&self.seen);
                    let result = |step: &str| seen.results.get(step).map(String::as_str);
                    let fits = |line: &&Line| {
                        line.rule
                            .as_ref()
                            .is_some_and(|rule| rule.fits(&incoming, round, result))
                    };
                    let otherwise = || {
                        self.workflow
                            .lines_from(&step.id)
                            .find(|line| line.rule.is_none())
                    };
                    self.workflow
                        .lines_from(&step.id)
                        .find(fits)
                        .or_else(otherwise)
                        .map(|line| line.id.clone())
                };
                let Some(way) = way else {
                    return self.fail(
                        record,
                        "no rule fits, and no line is for everything else".into(),
                    );
                };
                record.ways = Some(vec![way]);
                self.done(step, record, items)
            }
            StepKind::Decision {
                by: Decider::Agent,
                agent,
                task,
            } => {
                self.host.keep(record.clone());
                let mut prompt = self.prompt(*agent, task, &items);
                let names: Vec<String> = self
                    .workflow
                    .lines_from(&step.id)
                    .map(|line| format!("- {}", line.name.trim()))
                    .collect();
                prompt += &format!(
                    "\n\n# Decision\n\nDecide which way the work goes on. Give your reasons briefly and end your \
                     answer with a line `DECISION: <name>` that names exactly one of:\n{}",
                    names.join("\n")
                );
                let decide = |answer: &Answer| {
                    self.decision(&step.id, &answer.text)
                        .ok_or_else(|| "the agent has not named one of the ways".to_owned())
                };
                // Asked once more, because small models forget the last line.
                match self
                    .work(step, *agent, &mut record, prompt, 2, decide)
                    .await
                {
                    Ok((answer, way)) => {
                        record.result = answer;
                        record.ways = Some(vec![way]);
                        self.done(step, record, items)
                    }
                    Err(message) => self.fail(record, message),
                }
            }
            StepKind::Agent { agent, task, retry } => {
                self.host.keep(record.clone());
                let mut prompt = self.prompt(*agent, task, &items);
                if self.workflow.lines_from(&step.id).next().is_some() {
                    prompt += "\n\nYour last message is handed on to those who go on with the work. Put into it \
                               what they need to know.";
                }
                let attempts = if *retry { 2 } else { 1 };
                match self
                    .work(step, *agent, &mut record, prompt, attempts, |_| Ok(()))
                    .await
                {
                    Ok((answer, ())) => {
                        record.result = answer;
                        self.done(step, record, items)
                    }
                    Err(message) => self.fail(record, message),
                }
            }
            StepKind::Workflow { workflow, task } => {
                self.host.keep(record.clone());
                let input = match task.trim() {
                    "" if items.is_empty() => self.input.clone(),
                    "" => join(&items),
                    task => self.fill(task),
                };
                let Some(id) = workflow else {
                    return self.fail(record, "no workflow is chosen".into());
                };
                let path = format!("{}:{round}/", record.step);
                let (host, plan) = (Arc::clone(&self.host), Arc::clone(&self.plan));
                match walk_one(host, plan, *id, path, input).await {
                    Ok(End {
                        state: RunState::Done,
                        result,
                    }) => {
                        record.result = shorten(result);
                        self.done(step, record, items)
                    }
                    Ok(End {
                        state: RunState::Waiting,
                        ..
                    }) => Outgoing::Waits,
                    Ok(_) => self.fail(record, "a step of the workflow failed".into()),
                    Err(error) => self.fail(record, format!("{error:#}")),
                }
            }
        }
    }

    /// Lets the agent work until `check` accepts its answer.
    async fn work<T>(
        &self,
        step: &Step,
        agent: Option<Uuid>,
        record: &mut Record,
        prompt: String,
        attempts: u32,
        check: impl Fn(&Answer) -> Result<T, String>,
    ) -> Result<(String, T), String> {
        let agent = agent.ok_or("no agent is chosen")?;
        let mut attempt = 0;
        loop {
            attempt += 1;
            let job = Job {
                step: record.step.clone(),
                round: record.round,
                name: step.name.clone(),
                agent,
                decides: matches!(step.kind, StepKind::Decision { .. }),
                prompt: prompt.clone(),
            };
            let result = self.host.work(job).await.and_then(|answer| {
                record.model = answer.model.clone().or(record.model.take());
                // The first attempt has cost something, too.
                if let Some(tokens) = answer.tokens {
                    *record.tokens.get_or_insert(0) += tokens;
                }
                if let Some(cost) = answer.cost {
                    *record.cost.get_or_insert(0.0) += cost;
                }
                let checked = check(&answer)?;
                Ok((shorten(answer.text), checked))
            });
            if result.is_ok() || attempt >= attempts {
                return result;
            }
        }
    }

    fn done(&self, step: &Step, mut record: Record, items: Vec<Item>) -> Outgoing {
        record.state = RecordState::Done;
        record.finished_at = Some(now());
        self.host.keep(record.clone());
        self.replay(step, &record, items)
    }

    fn fail(&self, mut record: Record, message: String) -> Outgoing {
        record.state = RecordState::Failed;
        record.message = shorten(message);
        record.finished_at = Some(now());
        self.host.keep(record);
        Outgoing::Fails
    }

    /// What a step that is done hands on.
    fn replay(&self, step: &Step, record: &Record, mut items: Vec<Item>) -> Outgoing {
        let said = || Item {
            from: step.id.clone(),
            name: step.name.clone(),
            text: record.result.clone(),
        };
        match step.kind {
            StepKind::Agent { .. } | StepKind::Workflow { .. } => items = vec![said()],
            // The note of the person comes on top of what they have seen.
            StepKind::Approval { .. } if !record.result.trim().is_empty() => items.push(said()),
            StepKind::Approval { .. } | StepKind::Decision { .. } => {}
        }
        let is_silent = matches!(
            step.kind,
            StepKind::Decision {
                by: Decider::Rules,
                ..
            }
        );
        Outgoing::On {
            result: (!is_silent).then(|| record.result.clone()),
            ways: record.ways.clone(),
            items,
        }
    }

    fn fill(&self, text: &str) -> String {
        let seen = lock(&self.seen);
        fill(text, |name| {
            if name == INPUT {
                return Some(self.input.clone());
            }
            let step = self.named(name)?;
            let result = seen
                .results
                .get(&step.id)
                .filter(|result| !result.trim().is_empty());
            Some(
                result
                    .cloned()
                    .unwrap_or_else(|| "(no result yet)".to_owned()),
            )
        })
    }

    fn named(&self, name: &str) -> Option<&Step> {
        let name = name.trim().to_lowercase();
        self.workflow
            .steps
            .iter()
            .find(|step| step.name.trim().to_lowercase() == name)
    }

    /// Role, task, and what has arrived unless the task names it already.
    fn prompt(&self, agent: Option<Uuid>, task: &str, items: &[Item]) -> String {
        let role = agent
            .and_then(|id| self.plan.agents.get(&id))
            .map(|agent| agent.definition.role.trim())
            .unwrap_or_default();
        let names = placeholders(task);
        let named: HashSet<&str> = names
            .iter()
            .filter_map(|name| Some(self.named(name)?.id.as_str()))
            .collect();
        let others: Vec<Item> = items
            .iter()
            .filter(|item| !named.contains(item.from.as_str()))
            .cloned()
            .collect();
        let mut parts = Vec::new();
        if !role.is_empty() {
            parts.push(role.to_owned());
        }
        let task = self.fill(task);
        if !task.trim().is_empty() {
            parts.push(format!("# Task\n\n{}", task.trim()));
        }
        if !others.is_empty() {
            parts.push(format!(
                "# Results of the steps before\n\n{}",
                sections(&others)
            ));
        } else if items.is_empty() && !names.contains(&INPUT) && !self.input.trim().is_empty() {
            // The first steps would otherwise not know what it is about.
            parts.push(format!(
                "# What the user has entered\n\n{}",
                self.input.trim()
            ));
        }
        parts.join("\n\n")
    }

    /// The line that the last `DECISION:` of an answer names.
    fn decision(&self, step: &str, answer: &str) -> Option<String> {
        let plain = |text: &str| {
            text.trim_matches(|c: char| {
                c.is_whitespace() || matches!(c, '*' | '`' | '"' | '.' | '<' | '>' | '_')
            })
            .to_lowercase()
        };
        let chosen = answer.lines().rev().find_map(|line| {
            let line = plain(line);
            line.strip_prefix("decision").and_then(|rest| {
                Some(plain(
                    rest.trim_start_matches(['*', ' ']).strip_prefix(':')?,
                ))
            })
        })?;
        self.workflow
            .lines_from(step)
            .find(|line| plain(&line.name) == chosen)
            .map(|line| line.id.clone())
    }
}

fn now() -> i64 {
    chrono::Utc::now().timestamp()
}

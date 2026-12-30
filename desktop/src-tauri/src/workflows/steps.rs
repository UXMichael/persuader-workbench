//! An agent works at a step: an unchanged `persuader --acp`, with the user's config, rules and tools. Its questions go
//! to the window; nothing here answers them.

use super::engine::Answer;
use crate::agent::{AgentEvent, StepAgent};
use persuader_workflows::{McpServer, Mode, Transport};
use serde::Serialize;
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use tokio::process::Command;
use tokio::sync::mpsc;

/// The ACP `mcpServers` for the servers of an agent. `variable` gives the user's environment variables.
pub fn acp_servers(
    servers: &[McpServer],
    variable: impl Fn(&str) -> Option<String>,
) -> Result<Value, String> {
    let value =
        |name: &str| variable(name).ok_or(format!("the environment variable `{name}` is not set"));
    let entries = servers.iter().map(|McpServer { name, transport }| match transport {
        Transport::Program { command, args, env } => {
            let env: Result<Vec<Value>, String> =
                env.iter().map(|name| Ok(json!({"name": name, "value": value(name)?}))).collect();
            Ok(json!({"name": name, "command": command, "args": args, "env": env?}))
        }
        Transport::Http { url, token_env } => {
            let mut headers = vec![];
            if let Some(variable) = token_env {
                if !is_private(url) {
                    return Err(format!("the token for `{name}` would leave this computer without encryption"));
                }
                headers.push(json!({"name": "Authorization", "value": format!("Bearer {}", value(variable)?)}));
            }
            Ok(json!({"type": "http", "name": name, "url": url, "headers": headers}))
        }
    });
    entries
        .collect::<Result<Vec<_>, String>>()
        .map(Value::Array)
}

fn is_private(url: &str) -> bool {
    tauri::Url::parse(url).is_ok_and(|url| {
        url.scheme() == "https"
            || matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"))
    })
}

pub fn mode_name(mode: Mode) -> &'static str {
    match mode {
        Mode::Code => "code",
        Mode::Ask => "ask",
    }
}

/// Tool calls that an interrupted agent is reminded of.
const REMEMBERED: usize = 50;

/// The texts of an answer; what it says after its last tool call is the result.
#[derive(Debug, Default)]
pub struct Talk {
    last: String,
    /// What it said before its last tool call, for one that says nothing afterwards.
    before: String,
    /// Of the current turn, which persuader counts up.
    tokens: Option<u64>,
    cost: Option<f64>,
    /// Of the turns before.
    spent: (Option<u64>, Option<f64>),
    /// What it did since its last finished turn, for when that is lost.
    did: Vec<String>,
}

impl Talk {
    pub fn hear(&mut self, update: &Value) {
        match update["sessionUpdate"].as_str() {
            Some("agent_message_chunk") => {
                let text = update["content"]["text"].as_str().unwrap_or_default();
                if !is_notice(text) {
                    self.last += text;
                }
            }
            Some("tool_call") => {
                self.set_aside();
                self.did
                    .extend(update["title"].as_str().map(|title| format!("- {title}")));
                let old = self.did.len().saturating_sub(REMEMBERED);
                self.did.drain(..old);
            }
            Some("session_info_update") => {
                let usage = &update["_meta"]["persuader"]["usage"]["answer"];
                if let (Some(prompt), Some(completion)) = (
                    usage["promptTokens"].as_u64(),
                    usage["completionTokens"].as_u64(),
                ) {
                    self.tokens = Some(prompt + completion);
                    self.cost = usage["cost"].as_f64();
                }
            }
            _ => {}
        }
    }

    fn set_aside(&mut self) {
        let said = std::mem::take(&mut self.last);
        if !said.trim().is_empty() {
            self.before = said;
        }
    }

    /// The agent gets another message.
    fn next_turn(&mut self) {
        self.set_aside();
        self.spent = self.used();
        (self.tokens, self.cost) = (None, None);
    }

    /// Tokens and costs of all turns.
    fn used(&self) -> (Option<u64>, Option<f64>) {
        let (tokens, cost) = self.spent;
        (
            tokens.map_or(self.tokens, |spent| Some(spent + self.tokens.unwrap_or(0))),
            cost.map_or(self.cost, |spent| Some(spent + self.cost.unwrap_or(0.0))),
        )
    }

    fn result(&self) -> &str {
        match self.last.trim() {
            "" => self.before.trim(),
            last => last,
        }
    }
}

/// What persuader itself adds to an answer, for the user and not for the next step: `take_notices` in its
/// `src/acp/mod.rs`.
fn is_notice(text: &str) -> bool {
    text.starts_with("\n\n> ") && text.ends_with('\n')
}

/// The access to the project is on this computer. Where a proxy is set with a variable, the agent would send the
/// requests for it there, with the token.
pub fn without_proxy(mut command: Command) -> Command {
    let set = |name: &str| {
        std::env::var(name)
            .ok()
            .filter(|value| !value.trim().is_empty())
    };
    if ["HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"]
        .iter()
        .any(|name| set(name).is_some())
    {
        let mut hosts = set("NO_PROXY").or(set("no_proxy")).unwrap_or_default();
        hosts += if hosts.is_empty() {
            "127.0.0.1"
        } else {
            ",127.0.0.1"
        };
        command.env("NO_PROXY", &hosts);
        command.env("no_proxy", &hosts);
    }
    command
}

/// A message of the user to the agent of a step.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Note {
    pub text: String,
    /// The agent has got it.
    pub read: bool,
}

/// What the user writes to an agent while it works.
#[derive(Default)]
pub struct Inbox(Mutex<Notes>);

#[derive(Default)]
struct Notes {
    all: Vec<String>,
    /// How many of them the agent has got.
    read: usize,
    /// The agent was interrupted for one of them.
    interrupted: bool,
    /// The agent is done, so nobody would read another one.
    closed: bool,
}

impl Inbox {
    /// With what the user wrote when the step was worked at before.
    pub fn new(earlier: Vec<String>) -> Self {
        Self(Mutex::new(Notes {
            read: earlier.len(),
            all: earlier,
            ..Notes::default()
        }))
    }

    fn lock(&self) -> MutexGuard<'_, Notes> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The agent gets it after its answer, or at once with `interrupt`, which has to end what it does.
    /// It runs under the lock, so that it never hits the turn that has the message already.
    pub fn write(&self, text: &str, interrupt: Option<impl FnOnce()>) -> Result<(), String> {
        let mut notes = self.lock();
        if notes.closed {
            return Err("the agent is done with this step already".to_owned());
        }
        notes.all.push(text.to_owned());
        if let Some(interrupt) = interrupt {
            notes.interrupted = true;
            interrupt();
        }
        Ok(())
    }

    pub fn notes(&self) -> Vec<Note> {
        let notes = self.lock();
        let note = |(index, text): (usize, &String)| Note {
            text: text.clone(),
            read: index < notes.read,
        };
        notes.all.iter().enumerate().map(note).collect()
    }
}

/// The first message, also after an interruption: persuader forgets a turn that was cancelled, and with it the task.
fn first_message(task: &str, interrupted: Option<&Talk>, notes: &[String]) -> String {
    let mut message = task.to_owned();
    if let Some(talk) = interrupted {
        message += &reminder(talk);
    }
    if !notes.is_empty() {
        message += &format!(
            "\n\n# Messages of the user\n\nThe user has written this to you about your task. Follow it, also where the \
             task says something else.\n\n{}",
            notes.join("\n\n")
        );
    }
    message
}

fn next_message(interrupted: Option<&Talk>, notes: &[String]) -> String {
    format!(
        "The user has written to you while you worked:\n\n{}{}\n\nGo on with your task accordingly. Then give your whole \
         final answer again, in the form that the task asks for: only your last message counts.",
        notes.join("\n\n"),
        interrupted.map(reminder).unwrap_or_default()
    )
}

/// What an interrupted agent did, because it does not see that any more.
fn reminder(talk: &Talk) -> String {
    let mut text = "\n\n# You were interrupted\n\nYou have worked at this already, until the user interrupted you. What you \
                    have changed is still there, but you do not see any more what you did. Look at the current state \
                    before you go on, and do nothing twice."
        .to_owned();
    if !talk.did.is_empty() {
        text += &format!("\n\nYou had called these tools:\n{}", talk.did.join("\n"));
    }
    if !talk.result().is_empty() {
        text += &format!("\n\nYou had written last:\n\n{}", talk.result());
    }
    text
}

/// What an agent needs to work.
pub struct Assignment<'a> {
    pub folder: &'a Path,
    /// Those of the workspace besides `folder`.
    pub others: &'a [PathBuf],
    pub servers: &'a Value,
    pub mode: Mode,
    pub model: Option<&'a str>,
    pub prompt: &'a str,
    pub inbox: &'a Inbox,
}

/// Starts an agent, lets it answer, also to what the user writes meanwhile, and ends it. `on_start` gets it as soon as the process runs, so that it can be
/// stopped and answered from outside; `on_event` hears all it does.
pub async fn work(
    command: Command,
    assignment: Assignment<'_>,
    on_start: impl FnOnce(Arc<StepAgent>),
    on_event: impl Fn(&AgentEvent) + Send + Sync + 'static,
) -> Result<Answer, String> {
    let Assignment {
        folder,
        others,
        servers,
        mode,
        model,
        prompt,
        inbox,
    } = assignment;
    let (sender, mut events) = mpsc::unbounded_channel();
    let agent = Arc::new(StepAgent::launch(command, folder, move |event| {
        on_event(&event);
        let _ = sender.send(event);
    })?);
    on_start(Arc::clone(&agent));
    let answer = async {
        let model = agent.open(others, servers, mode_name(mode), model).await?;
        let mut talk = Talk::default();
        // Whether it has finished a turn and so remembers its task, and the first note it may not remember.
        let (mut knows_task, mut open) = (false, 0);
        {
            let mut notes = inbox.lock();
            notes.read = notes.all.len();
            notes.interrupted = false;
            agent.prompt(&first_message(prompt, None, &notes.all))?;
        }
        while let Some(event) = events.recv().await {
            match event {
                AgentEvent::Update { update } => talk.hear(&update),
                AgentEvent::Permission { .. } => {}
                AgentEvent::Exited(error) => return Err(error.in_words()),
                AgentEvent::TurnEnded {
                    error: Some(error), ..
                } => return Err(error),
                AgentEvent::TurnEnded { stop_reason, .. } => {
                    let mut notes = inbox.lock();
                    let interrupted = std::mem::take(&mut notes.interrupted)
                        && stop_reason.as_deref() == Some("cancelled");
                    let finished = stop_reason.as_deref() == Some("end_turn");
                    if finished {
                        (knows_task, open) = (true, notes.read);
                        talk.did.clear();
                    }
                    if (interrupted || finished) && notes.read < notes.all.len() {
                        let lost = interrupted.then_some(&talk);
                        let message = match knows_task {
                            true => next_message(lost, &notes.all[open..]),
                            false => first_message(prompt, lost, &notes.all[open..]),
                        };
                        notes.read = notes.all.len();
                        agent.prompt(&message)?;
                        talk.next_turn();
                        continue;
                    }
                    notes.closed = true;
                    let (tokens, cost) = talk.used();
                    return match (stop_reason.as_deref(), talk.result()) {
                        (Some("end_turn"), "") => Err("the agent has given no answer".to_owned()),
                        (Some("end_turn"), text) => Ok(Answer {
                            text: text.to_owned(),
                            model,
                            tokens,
                            cost,
                        }),
                        (reason, _) => Err(format!(
                            "the agent stopped before the end ({})",
                            reason.unwrap_or("no reason")
                        )),
                    };
                }
            }
        }
        Err("the agent ended".to_owned())
    };
    let answer = answer.await;
    agent.stop().await;
    answer
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::agent::fake_agent;
    use std::sync::Mutex;

    fn program(env: &[&str]) -> McpServer {
        let env = env.iter().map(|name| (*name).to_owned()).collect();
        let transport = Transport::Program {
            command: "npx".into(),
            args: vec!["-y".into()],
            env,
        };
        McpServer {
            name: "tool".into(),
            transport,
        }
    }

    fn http(url: &str) -> McpServer {
        let transport = Transport::Http {
            url: url.into(),
            token_env: Some("TOKEN".into()),
        };
        McpServer {
            name: "web".into(),
            transport,
        }
    }

    #[test]
    fn servers_get_the_values_of_variables() {
        let known = |name: &str| (name == "TOKEN").then(|| "t".to_owned());
        let servers =
            acp_servers(&[program(&["TOKEN"]), http("https://x.example")], known).unwrap();
        assert_eq!(
            servers,
            json!([
                {"name": "tool", "command": "npx", "args": ["-y"], "env": [{"name": "TOKEN", "value": "t"}]},
                {"type": "http", "name": "web", "url": "https://x.example",
                 "headers": [{"name": "Authorization", "value": "Bearer t"}]},
            ])
        );
        let error = acp_servers(&[program(&["OTHER"])], known).unwrap_err();
        assert!(error.contains("`OTHER`"), "{error}");
        assert!(acp_servers(&[http("http://localhost:3000/mcp")], known).is_ok());
        assert!(
            acp_servers(&[http("http://x.example")], known)
                .unwrap_err()
                .contains("encryption")
        );
    }

    #[test]
    fn the_result_is_what_comes_after_the_last_tool() {
        let mut talk = Talk::default();
        let say =
            |text: &str| json!({"sessionUpdate": "agent_message_chunk", "content": {"text": text}});
        talk.hear(&say("I look."));
        talk.hear(&json!({"sessionUpdate": "tool_call"}));
        assert_eq!(talk.result(), "I look.");
        talk.hear(&say("Do"));
        talk.hear(&say("ne."));
        talk.hear(&say("\n\n> The cost limit is near\n"));
        assert_eq!(talk.result(), "Done.");
        let usage = json!({"promptTokens": 10, "completionTokens": 2, "cost": 0.1});
        talk.hear(&json!({"sessionUpdate": "session_info_update", "_meta": {"persuader": {"usage": {"answer": usage}}}}));
        assert_eq!((talk.tokens, talk.cost), (Some(12), Some(0.1)));
    }

    #[tokio::test]
    async fn an_agent_asks_and_answers() {
        let folder = tempfile::tempdir().unwrap();
        let (servers, inbox) = (json!([]), Inbox::default());
        let assignment = |prompt| Assignment {
            folder: folder.path(),
            others: &[],
            servers: &servers,
            mode: Mode::Ask,
            model: Some("openai/x"),
            prompt,
            inbox: &inbox,
        };
        let running: Arc<Mutex<Option<Arc<StepAgent>>>> = Arc::default();
        let (keep, allow) = (Arc::clone(&running), Arc::clone(&running));
        let answer = work(
            fake_agent("ok"),
            assignment("ask"),
            move |agent| *keep.lock().unwrap() = Some(agent),
            move |event| {
                if let AgentEvent::Permission { id, .. } = event {
                    let agent = allow.lock().unwrap().clone().unwrap();
                    agent.answer(*id, Some("allow_once")).unwrap();
                }
            },
        );
        let answer = answer.await.unwrap();
        assert_eq!(
            (answer.text.as_str(), answer.model.as_deref()),
            ("Helloallow_once", Some("openai/x"))
        );

        let answer = work(fake_agent("broken"), assignment("ask"), |_| {}, |_| {}).await;
        assert!(answer.unwrap_err().contains("invalid config"));
    }

    /// What the agent gets last, when the user writes `text` as soon as it asks something.
    async fn write_when_asked(inbox: Arc<Inbox>, text: &'static str, now: bool) -> String {
        let folder = tempfile::tempdir().unwrap();
        let servers = json!([]);
        let running: Arc<Mutex<Option<Arc<StepAgent>>>> = Arc::default();
        let (keep, writing) = (Arc::clone(&running), Arc::clone(&inbox));
        let answer = work(
            fake_agent("repeats"),
            Assignment {
                folder: folder.path(),
                others: &[],
                servers: &servers,
                mode: Mode::Ask,
                model: None,
                prompt: "ask",
                inbox: &inbox,
            },
            move |agent| *keep.lock().unwrap() = Some(agent),
            move |event| {
                if let AgentEvent::Permission { id, .. } = event {
                    let agent = running.lock().unwrap().clone().unwrap();
                    writing
                        .write(text, now.then_some(|| agent.interrupt()))
                        .unwrap();
                    if !now {
                        agent.answer(*id, Some("allow_once")).unwrap();
                    }
                }
            },
        );
        answer.await.unwrap().text
    }

    #[tokio::test]
    async fn a_message_waits_for_the_end_of_the_answer() {
        let inbox = Arc::new(Inbox::default());
        let last = write_when_asked(Arc::clone(&inbox), "Use tabs", false).await;
        assert!(last.starts_with("The user has written to you"), "{last}");
        assert!(last.contains("Use tabs") && !last.contains("interrupted"));
        assert!(inbox.notes()[0].read);
        // Nobody would read it.
        assert!(inbox.write("More", None::<fn()>).is_err());
    }

    #[tokio::test]
    async fn an_interrupted_agent_gets_its_task_again() {
        let inbox = Arc::new(Inbox::default());
        let last = write_when_asked(inbox, "Use tabs", true).await;
        assert!(last.starts_with("ask\n\n# You were interrupted"), "{last}");
        assert!(
            last.contains("Hello") && last.ends_with("Use tabs"),
            "{last}"
        );
    }

    #[tokio::test]
    async fn another_agent_gets_what_was_written_before() {
        let inbox = Arc::new(Inbox::new(vec!["Use tabs".into()]));
        let last = write_when_asked(inbox, "-", false).await;
        assert!(
            last.starts_with("ask\n\n# Messages") && last.ends_with("Use tabs"),
            "{last}"
        );
    }

    #[test]
    fn tokens_of_all_turns_count() {
        let mut talk = Talk::default();
        let usage = |cost: Value| {
            let usage = json!({"promptTokens": 10, "completionTokens": 2, "cost": cost});
            json!({"sessionUpdate": "session_info_update", "_meta": {"persuader": {"usage": {"answer": usage}}}})
        };
        talk.hear(&usage(json!(0.5)));
        talk.next_turn();
        talk.hear(&usage(json!(0.25)));
        assert_eq!(talk.used(), (Some(24), Some(0.75)));
        talk.next_turn();
        talk.hear(&usage(Value::Null));
        assert_eq!(talk.used(), (Some(36), Some(0.75)));
    }
}

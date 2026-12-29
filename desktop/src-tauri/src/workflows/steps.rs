//! An agent works at a step: an unchanged `persuader --acp`, with the user's config, rules and tools. Its questions go
//! to the window; nothing here answers them.

use super::engine::Answer;
use crate::agent::{AgentEvent, StepAgent};
use persuader_workflows::{McpServer, Mode, Transport};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::sync::Arc;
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

/// The texts of an answer; what it says after its last tool call is the result.
#[derive(Debug, Default)]
pub struct Talk {
    last: String,
    /// What it said before its last tool call, for one that says nothing afterwards.
    before: String,
    tokens: Option<u64>,
    cost: Option<f64>,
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
                let said = std::mem::take(&mut self.last);
                if !said.trim().is_empty() {
                    self.before = said;
                }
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

/// What an agent needs to work.
pub struct Assignment<'a> {
    pub folder: &'a Path,
    /// Those of the workspace besides `folder`.
    pub others: &'a [PathBuf],
    pub servers: &'a Value,
    pub mode: Mode,
    pub model: Option<&'a str>,
    pub prompt: &'a str,
}

/// Starts an agent, lets it answer once and ends it. `on_start` gets it as soon as the process runs, so that it can be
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
    } = assignment;
    let (sender, mut events) = mpsc::unbounded_channel();
    let agent = Arc::new(StepAgent::launch(command, folder, move |event| {
        on_event(&event);
        let _ = sender.send(event);
    })?);
    on_start(Arc::clone(&agent));
    let answer = async {
        let model = agent.open(others, servers, mode_name(mode), model).await?;
        agent.prompt(prompt)?;
        let mut talk = Talk::default();
        while let Some(event) = events.recv().await {
            match event {
                AgentEvent::Update { update } => talk.hear(&update),
                AgentEvent::Permission { .. } => {}
                AgentEvent::Exited(error) => return Err(error.in_words()),
                AgentEvent::TurnEnded {
                    error: Some(error), ..
                } => return Err(error),
                AgentEvent::TurnEnded { stop_reason, .. } => {
                    return match (stop_reason.as_deref(), talk.result()) {
                        (Some("end_turn"), "") => Err("the agent has given no answer".to_owned()),
                        (Some("end_turn"), text) => Ok(Answer {
                            text: text.to_owned(),
                            model,
                            tokens: talk.tokens,
                            cost: talk.cost,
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
        let servers = json!([]);
        let assignment = |prompt| Assignment {
            folder: folder.path(),
            others: &[],
            servers: &servers,
            mode: Mode::Ask,
            model: Some("openai/x"),
            prompt,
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
}

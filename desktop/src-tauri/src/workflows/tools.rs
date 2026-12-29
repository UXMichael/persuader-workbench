//! What an agent of a workflow can do with the project on the server: read its boards, work items and milestones, and
//! create and change them.
//!
//! Each step with such an agent gets an MCP server of its own on this computer, for as long as the step runs. persuader
//! asks the user before each call, by their own rules, as for every other MCP server. The requests go out with the
//! sign-in of the user, so the server decides what is allowed. Neither the agent nor the window sees the token of the
//! server; the agent gets one that is good only here and only for this step.
//!
//! There is no tool to delete something, to say that a milestone is reached or to move an item to or out of "Done".
//! That stays with the user.

use super::engine::Boxed;
use anyhow::{Context, Result, anyhow, bail, ensure};
use axum::{Router, extract::Request, http::StatusCode, middleware, response::IntoResponse};
use chrono::NaiveDate;
use persuader_client::Answer;
use persuader_workflows::PROJECT_SERVER;
use rmcp::model::{
    CallToolRequestParams, CallToolResponse, CallToolResult, ContentBlock, Implementation,
    ListToolsResult, PaginatedRequestParams, ServerCapabilities, ServerConfig, Tool,
};
use rmcp::service::RequestContext;
use rmcp::transport::streamable_http_server::{
    StreamableHttpServerConfig, StreamableHttpService, session::never::NeverSessionManager,
};
use rmcp::{ErrorData, RoleServer, ServerHandler};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};
use std::fmt::Write;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use tokio::net::TcpListener;
use tokio::task::JoinHandle;
use uuid::Uuid;

/// Open items of a board that the agent sees at once; it can still read the others one by one.
const MAX_ITEMS: usize = 200;
/// Boards whose items the agent sees at the beginning.
const MAX_BOARDS: usize = 20;
/// What one call can create, so that the user can still read what they allow.
const MAX_NEW: usize = 50;

/// Sends a request to the server as the user: method, path and body.
pub type Send = Arc<
    dyn Fn(&'static str, String, Option<Value>) -> Boxed<Result<Answer>> + std::marker::Send + Sync,
>;

/// The access of one agent to one project.
#[derive(Clone)]
pub struct Project {
    pub id: Uuid,
    /// The name of the agent, which its comments begin with.
    pub agent: String,
    pub writes: bool,
    pub send: Send,
}

// What the server says; there is more.

#[derive(Deserialize)]
struct Named {
    id: Uuid,
    name: String,
}

#[derive(Deserialize)]
struct Details {
    name: String,
    #[serde(default)]
    description: String,
    teams: Vec<Named>,
    boards: Vec<BoardEntry>,
    #[serde(default)]
    milestones: Vec<Milestone>,
    manage: bool,
}

#[derive(Deserialize)]
struct BoardEntry {
    id: Uuid,
    name: String,
    open: i64,
    done: i64,
}

#[derive(Deserialize)]
struct Milestone {
    id: Uuid,
    name: String,
    #[serde(default)]
    description: String,
    due: Option<String>,
    reached_at: Option<String>,
    version: i64,
}

#[derive(Deserialize)]
struct Board {
    id: Uuid,
    name: String,
    items: Vec<Item>,
    #[serde(default)]
    milestones: Vec<Milestone>,
}

#[derive(Deserialize)]
struct Item {
    number: i64,
    kind: String,
    title: String,
    #[serde(default)]
    description: String,
    lane: String,
    assignee_id: Option<Uuid>,
    assignee: Option<String>,
    #[serde(default)]
    milestone_id: Option<Uuid>,
    version: i64,
}

#[derive(Deserialize)]
struct Comment {
    author: Option<String>,
    text: String,
}

#[derive(Deserialize)]
struct Numbered {
    number: i64,
}

// What the agent says.

#[derive(Deserialize)]
struct NewItem {
    title: String,
    #[serde(default)]
    description: String,
    kind: Option<String>,
    milestone: Option<String>,
    lane: Option<String>,
}

#[derive(Deserialize)]
struct NewMilestone {
    name: String,
    #[serde(default)]
    description: String,
    due: Option<String>,
}

const KINDS: [&str; 4] = ["user_story", "task", "bug", "epic"];
const LANES: [&str; 5] = ["backlog", "ready", "in_progress", "review", "done"];

const DONE: &str = "done";

fn is_same(one: &str, other: &str) -> bool {
    one.trim().to_lowercase() == other.trim().to_lowercase()
}

/// "In Progress" and "in-progress" are `in_progress`.
fn word(text: &str) -> String {
    text.trim().to_lowercase().replace([' ', '-'], "_")
}

fn kind(text: Option<&str>) -> Result<String> {
    let kind = match text.map(word).as_deref() {
        None | Some("" | "story") => KINDS[0].to_owned(),
        Some(kind) => kind.to_owned(),
    };
    ensure!(
        KINDS.contains(&kind.as_str()),
        "the kind is one of {}",
        KINDS.join(", ")
    );
    Ok(kind)
}

fn lane(text: &str) -> Result<String> {
    let lane = word(text);
    ensure!(
        LANES.contains(&lane.as_str()),
        "the lane is one of {}",
        LANES[..4].join(", ")
    );
    ensure!(lane != DONE, "only the user moves work items to Done");
    Ok(lane)
}

/// None for an empty text, which means no day.
fn day(text: Option<&str>) -> Result<Option<String>> {
    let Some(text) = text.map(str::trim).filter(|text| !text.is_empty()) else {
        return Ok(None);
    };
    let day = NaiveDate::parse_from_str(text, "%Y-%m-%d")
        .with_context(|| format!("`{text}` is no date such as 2027-03-31"))?;
    Ok(Some(day.to_string()))
}

/// Finds something by its name or id.
fn named<'a, T>(
    all: &'a [T],
    what: &str,
    wanted: &str,
    name: impl Fn(&T) -> (Uuid, &str),
) -> Result<&'a T> {
    let found = all.iter().find(|entry| {
        let (id, name) = name(entry);
        is_same(name, wanted) || id.to_string() == wanted.trim()
    });
    found.with_context(|| {
        let names: Vec<String> = all
            .iter()
            .map(|entry| format!("\"{}\"", name(entry).1))
            .collect();
        match names.is_empty() {
            true => format!("the project has no {what} yet"),
            false => format!(
                "there is no {what} \"{}\"; there are {}",
                wanted.trim(),
                names.join(", ")
            ),
        }
    })
}

fn milestone<'a>(all: &'a [Milestone], wanted: &str) -> Result<&'a Milestone> {
    named(all, "milestone", wanted, |entry| (entry.id, &entry.name))
}

/// Indents what belongs to an entry of a list.
fn indented(text: &str) -> String {
    text.trim()
        .lines()
        .map(|line| format!("  {line}\n"))
        .collect()
}

/// Reads the arguments; what is missing or wrong is said to the agent.
fn read<T: DeserializeOwned>(arguments: &Value, name: &str) -> Result<T> {
    let value = arguments.get(name).filter(|value| !value.is_null());
    let value = value.with_context(|| format!("`{name}` is missing"))?;
    // Some models write numbers and lists as texts.
    let parsed = value
        .as_str()
        .and_then(|text| serde_json::from_str(text).ok());
    serde_json::from_value(value.clone())
        .or_else(|error| parsed.map_or(Err(error), serde_json::from_value))
        .with_context(|| format!("`{name}` is not as described"))
}

fn text<'a>(arguments: &'a Value, name: &str) -> Option<&'a str> {
    arguments.get(name).and_then(Value::as_str)
}

fn needed<'a>(arguments: &'a Value, name: &str) -> Result<&'a str> {
    text(arguments, name)
        .filter(|text| !text.trim().is_empty())
        .with_context(|| format!("`{name}` is missing"))
}

/// What the server has against a request, in words that help the agent.
fn refusal(Answer { status, body }: &Answer) -> anyhow::Error {
    let issues: Vec<String> = body["issues"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|issue| {
            Some(format!(
                "{}: {}",
                issue["path"].as_str()?,
                issue["message"].as_str()?
            ))
        })
        .collect();
    match body["error"].as_str().unwrap_or_default() {
        "forbidden" => anyhow!("the user has no right to do this in the project"),
        "not_found" => anyhow!("the server does not have it any more"),
        "outdated" => anyhow!("somebody else has changed it meanwhile; read it again"),
        "name_taken" => anyhow!("the name is taken"),
        "refused" => anyhow!(
            "a plugin of the server refuses it: {}",
            body["message"].as_str().unwrap_or_default()
        ),
        "sign_in_required" => anyhow!("the session of the user at the server has ended"),
        _ if !issues.is_empty() => anyhow!("{}", issues.join("; ")),
        error => anyhow!("the server answered with {status} {error}"),
    }
}

impl Project {
    async fn ask<T: DeserializeOwned>(
        &self,
        method: &'static str,
        path: String,
        body: Option<Value>,
    ) -> Result<T> {
        let answer = (self.send)(method, path, body).await?;
        ensure!((200..300).contains(&answer.status), refusal(&answer));
        serde_json::from_value(answer.body)
            .context("the server answered with something this version does not know")
    }

    async fn details(&self) -> Result<Details> {
        self.ask("GET", format!("/api/v1/projects/{}", self.id), None)
            .await
    }

    async fn open_board(&self, id: Uuid) -> Result<Board> {
        self.ask("GET", format!("/api/v1/boards/{id}"), None).await
    }

    async fn board(&self, arguments: &Value) -> Result<Board> {
        let wanted = needed(arguments, "board")?;
        let project = self.details().await?;
        let board = named(&project.boards, "board", wanted, |board| {
            (board.id, &board.name)
        })?;
        self.open_board(board.id).await
    }

    async fn item(&self, arguments: &Value) -> Result<(Board, Item)> {
        let mut board = self.board(arguments).await?;
        let number: i64 = read(arguments, "number")?;
        let place = board.items.iter().position(|item| item.number == number);
        let place =
            place.with_context(|| format!("\"{}\" has no work item #{number}", board.name))?;
        let item = board.items.swap_remove(place);
        Ok((board, item))
    }

    /// The boards with their open items and the milestones, as the agent gets them with its task.
    pub async fn overview(&self) -> Result<String> {
        let project = self.details().await?;
        let mut text = format!(
            "Project: {}\n{}",
            project.name,
            indented(&project.description)
        );
        text += "\nMilestones:\n";
        if project.milestones.is_empty() {
            text += "- none yet\n";
        }
        for milestone in &project.milestones {
            let due = milestone
                .due
                .as_deref()
                .map_or("no date".to_owned(), |due| format!("due {due}"));
            let reached = if milestone.reached_at.is_some() {
                ", reached"
            } else {
                ""
            };
            let _ = write!(
                text,
                "- \"{}\", {due}{reached}\n{}",
                milestone.name,
                indented(&milestone.description)
            );
        }
        text += "\nBoards:\n";
        if project.boards.is_empty() {
            text += match (self.writes, project.manage) {
                (true, true) => "- none yet; create one before you create work items\n",
                (true, false) => {
                    "- none yet, and the user may not create one; say so in your answer\n"
                }
                _ => "- none yet\n",
            };
        }
        for (index, entry) in project.boards.iter().enumerate() {
            let _ = writeln!(
                text,
                "- \"{}\", {} open and {} done work items",
                entry.name, entry.open, entry.done
            );
            if index < MAX_BOARDS && entry.open > 0 {
                text += &indented(&list(&self.open_board(entry.id).await?));
            }
        }
        Ok(text)
    }

    async fn read_board(&self, arguments: &Value) -> Result<String> {
        let board = self.board(arguments).await?;
        let done = board.items.iter().filter(|item| item.lane == DONE).count();
        Ok(format!(
            "Board \"{}\", {done} work items are done, these are open:\n{}",
            board.name,
            list(&board)
        ))
    }

    async fn read_item(&self, arguments: &Value) -> Result<String> {
        let (board, item) = self.item(arguments).await?;
        let path = format!("/api/v1/boards/{}/items/{}/comments", board.id, item.number);
        let comments: Vec<Comment> = self.ask("GET", path, None).await?;
        let mut text = format!(
            "{}Assigned to: {}\n\n{}\n",
            line(&item, &board.milestones),
            item.assignee.as_deref().unwrap_or("nobody"),
            item.description.trim()
        );
        for Comment {
            author,
            text: comment,
        } in comments
        {
            let author = author.unwrap_or("a former user".to_owned());
            let _ = write!(text, "\nComment of {author}:\n{}", indented(&comment));
        }
        Ok(text)
    }

    async fn create_board(&self, arguments: &Value) -> Result<String> {
        let name = needed(arguments, "name")?.trim();
        let project = self.details().await?;
        if let Some(board) = project
            .boards
            .iter()
            .find(|board| is_same(&board.name, name))
        {
            return Ok(format!("The board \"{}\" exists already.", board.name));
        }
        ensure!(
            project.manage,
            "the user may not create boards in this project; somebody who leads it has to do it"
        );
        // As the form for a new board suggests it.
        let team = project.teams.first();
        let body = json!({"name": name, "team_id": team.map(|team| team.id)});
        let _: Value = self
            .ask(
                "POST",
                format!("/api/v1/projects/{}/boards", self.id),
                Some(body),
            )
            .await?;
        Ok(match team {
            Some(team) => format!(
                "Created the board \"{name}\" for the team \"{}\".",
                team.name
            ),
            None => format!("Created the board \"{name}\"."),
        })
    }

    async fn create_milestones(&self, arguments: &Value) -> Result<String> {
        let wanted: Vec<NewMilestone> = read(arguments, "milestones")?;
        check_count(wanted.len())?;
        // Before the first one is created, so that a mistake leaves nothing behind.
        let days = wanted
            .iter()
            .map(|milestone| day(milestone.due.as_deref()))
            .collect::<Result<Vec<_>>>()?;
        let project = self.details().await?;
        let mut names: Vec<String> = project
            .milestones
            .into_iter()
            .map(|milestone| milestone.name)
            .collect();
        let mut done = String::new();
        for (
            NewMilestone {
                name, description, ..
            },
            due,
        ) in wanted.into_iter().zip(days)
        {
            let name = name.trim().to_owned();
            if names.iter().any(|other| is_same(other, &name)) {
                let _ = writeln!(done, "- \"{name}\" exists already");
                continue;
            }
            let body =
                json!({"name": name, "description": description, "due": due, "reached": false});
            let path = format!("/api/v1/projects/{}/milestones", self.id);
            let created: Result<Value> = self.ask("POST", path, Some(body)).await;
            created.map_err(|error| stopped(&error, &name, &done))?;
            let _ = writeln!(done, "- created \"{name}\"");
            names.push(name);
        }
        Ok(done)
    }

    async fn create_items(&self, arguments: &Value) -> Result<String> {
        let wanted: Vec<NewItem> = read(arguments, "items")?;
        check_count(wanted.len())?;
        let board = self.board(arguments).await?;
        // Before the first one is created, so that a mistake leaves nothing behind.
        let bodies = wanted
            .iter()
            .map(|item| {
                let title = item.title.trim();
                ensure!(!title.is_empty(), "each work item needs a title");
                let belongs = item
                    .milestone
                    .as_deref()
                    .filter(|name| !name.trim().is_empty());
                let belongs = belongs
                    .map(|name| milestone(&board.milestones, name))
                    .transpose()?;
                Ok(json!({
                    "kind": kind(item.kind.as_deref())?,
                    "title": title,
                    "description": item.description,
                    "assignee_id": null,
                    "milestone_id": belongs.map(|milestone| milestone.id),
                    "lane": lane(item.lane.as_deref().unwrap_or(LANES[0]))?,
                }))
            })
            .collect::<Result<Vec<_>>>()?;
        let mut known: Vec<(i64, String)> = board
            .items
            .into_iter()
            .filter(|item| item.lane != DONE)
            .map(|item| (item.number, item.title))
            .collect();
        let mut done = String::new();
        for body in bodies {
            let title = body["title"].as_str().unwrap_or_default().to_owned();
            if let Some((number, _)) = known.iter().find(|(_, other)| is_same(other, &title)) {
                let _ = writeln!(done, "- \"{title}\" exists already as #{number}");
                continue;
            }
            let created: Result<Numbered> = self
                .ask(
                    "POST",
                    format!("/api/v1/boards/{}/items", board.id),
                    Some(body),
                )
                .await;
            let Numbered { number } = created.map_err(|error| stopped(&error, &title, &done))?;
            let _ = writeln!(done, "- created #{number} \"{title}\"");
            known.push((number, title));
        }
        Ok(format!("Board \"{}\":\n{done}", board.name))
    }

    async fn update_item(&self, arguments: &Value) -> Result<String> {
        let (board, item) = self.item(arguments).await?;
        let belongs = match text(arguments, "milestone") {
            None => item.milestone_id,
            Some("") => None,
            Some(name) => Some(milestone(&board.milestones, name)?.id),
        };
        let kind = match text(arguments, "kind") {
            None => item.kind,
            some => kind(some)?,
        };
        let body = json!({
            "kind": kind,
            "title": text(arguments, "title").unwrap_or(&item.title),
            "description": text(arguments, "description").unwrap_or(&item.description),
            "assignee_id": item.assignee_id,
            "milestone_id": belongs,
            "version": item.version,
        });
        let path = format!("/api/v1/boards/{}/items/{}", board.id, item.number);
        let _: Value = self.ask("PUT", path, Some(body)).await?;
        Ok(format!("Changed #{} on \"{}\".", item.number, board.name))
    }

    async fn move_item(&self, arguments: &Value) -> Result<String> {
        let lane = lane(needed(arguments, "lane")?)?;
        let (board, item) = self.item(arguments).await?;
        ensure!(
            item.lane != DONE,
            "#{} is done; only the user takes it up again",
            item.number
        );
        let path = format!("/api/v1/boards/{}/items/{}/move", board.id, item.number);
        let _: Value = self
            .ask("POST", path, Some(json!({"lane": lane, "before": null})))
            .await?;
        Ok(format!(
            "Moved #{} on \"{}\" to {lane}.",
            item.number, board.name
        ))
    }

    async fn comment_item(&self, arguments: &Value) -> Result<String> {
        let comment = needed(arguments, "text")?.trim();
        let (board, item) = self.item(arguments).await?;
        let path = format!("/api/v1/boards/{}/items/{}/comments", board.id, item.number);
        // It appears under the name of the user, so it has to say who wrote it.
        let body = json!({"text": format!("[{}] {comment}", self.agent)});
        let _: Value = self.ask("POST", path, Some(body)).await?;
        Ok(format!(
            "Commented on #{} on \"{}\".",
            item.number, board.name
        ))
    }

    async fn update_milestone(&self, arguments: &Value) -> Result<String> {
        let project = self.details().await?;
        let old = milestone(&project.milestones, needed(arguments, "milestone")?)?;
        let due = match text(arguments, "due") {
            None => old.due.clone(),
            some => day(some)?,
        };
        let body = json!({
            "name": text(arguments, "name").unwrap_or(&old.name),
            "description": text(arguments, "description").unwrap_or(&old.description),
            "due": due,
            "reached": old.reached_at.is_some(),
            "version": old.version,
        });
        let _: Value = self
            .ask("PUT", format!("/api/v1/milestones/{}", old.id), Some(body))
            .await?;
        Ok(format!("Changed the milestone \"{}\".", old.name))
    }

    async fn call(&self, tool: &str, arguments: &Value) -> Result<String> {
        ensure!(
            self.tools().iter().any(|known| known.name == tool),
            "there is no tool `{tool}`"
        );
        match tool {
            "read_project" => self.overview().await,
            "read_board" => self.read_board(arguments).await,
            "read_item" => self.read_item(arguments).await,
            "create_board" => self.create_board(arguments).await,
            "create_milestones" => self.create_milestones(arguments).await,
            "create_items" => self.create_items(arguments).await,
            "update_item" => self.update_item(arguments).await,
            "move_item" => self.move_item(arguments).await,
            "comment_item" => self.comment_item(arguments).await,
            "update_milestone" => self.update_milestone(arguments).await,
            _ => bail!("there is no tool `{tool}`"),
        }
    }

    fn tools(&self) -> Vec<Tool> {
        let board = json!({"type": "string", "description": "The name of the board"});
        let number =
            json!({"type": "integer", "description": "The number of the work item, as in #12"});
        let kinds = json!({"type": "string", "enum": KINDS});
        let lanes = json!({"type": "string", "enum": LANES[..4]});
        let due =
            json!({"type": "string", "description": "A day such as 2027-03-31; empty for none"});
        let string = json!({"type": "string"});
        let mut tools = vec![
            tool(
                "read_project",
                "Reads the boards with their open work items, and the milestones.",
                &[],
                json!({}),
            ),
            tool(
                "read_board",
                "Reads the open work items of a board.",
                &["board"],
                json!({"board": board}),
            ),
            tool(
                "read_item",
                "Reads a work item with its description and comments.",
                &["board", "number"],
                json!({"board": board, "number": number}),
            ),
        ];
        if !self.writes {
            return tools;
        }
        let new_milestone = json!({
            "type": "object",
            "required": ["name"],
            "properties": {
                "name": string,
                "description": {"type": "string", "description": "How one can tell that it is reached"},
                "due": due,
            },
        });
        let new_item = json!({
            "type": "object",
            "required": ["title"],
            "properties": {
                "title": string,
                "description": {"type": "string", "description": "What it is for, with acceptance criteria"},
                "kind": kinds,
                "milestone": {"type": "string", "description": "The name of the milestone it leads to"},
                "lane": lanes,
            },
        });
        tools.extend([
            tool("create_board", "Creates a board in the project.", &["name"], json!({"name": string})),
            tool(
                "create_milestones",
                "Creates milestones, all of them in one call. Those that exist already are left out.",
                &["milestones"],
                json!({"milestones": {"type": "array", "maxItems": MAX_NEW, "items": new_milestone}}),
            ),
            tool(
                "create_items",
                "Creates work items on a board, all of them in one call. The board and the milestones have to exist. \
                 Without a kind they are user stories, without a lane they go to the backlog. Open ones with the same \
                 title are left out.",
                &["board", "items"],
                json!({"board": board, "items": {"type": "array", "maxItems": MAX_NEW, "items": new_item}}),
            ),
            tool(
                "update_item",
                "Changes a work item. What is not given stays.",
                &["board", "number"],
                json!({
                    "board": board, "number": number, "title": string, "description": string, "kind": kinds,
                    "milestone": {"type": "string", "description": "The name of the milestone; empty for none"},
                }),
            ),
            tool(
                "move_item",
                "Moves a work item to another lane. Only the user moves one to Done.",
                &["board", "number", "lane"],
                json!({"board": board, "number": number, "lane": lanes}),
            ),
            tool(
                "comment_item",
                "Writes a comment on a work item.",
                &["board", "number", "text"],
                json!({"board": board, "number": number, "text": string}),
            ),
            tool(
                "update_milestone",
                "Changes a milestone. What is not given stays. Only the user says that one is reached.",
                &["milestone"],
                json!({
                    "milestone": {"type": "string", "description": "The name it has now"},
                    "name": string, "description": string, "due": due,
                }),
            ),
        ]);
        tools
    }
}

fn check_count(count: usize) -> Result<()> {
    ensure!(count > 0, "the list is empty");
    ensure!(count <= MAX_NEW, "at most {MAX_NEW} at once");
    Ok(())
}

/// Says what was created before something went wrong, so that the agent does not begin again.
fn stopped(error: &anyhow::Error, name: &str, done: &str) -> anyhow::Error {
    let before = if done.is_empty() { "nothing\n" } else { done };
    anyhow!(
        "could not create \"{name}\": {error:#}\nBefore that:\n{before}Nothing after it was created."
    )
}

/// The open items, those furthest along first.
fn list(board: &Board) -> String {
    let mut open: Vec<&Item> = board
        .items
        .iter()
        .filter(|item| item.lane != DONE)
        .collect();
    let far = |item: &Item| LANES.iter().position(|lane| *lane == item.lane);
    open.sort_by_key(|item| std::cmp::Reverse(far(item)));
    let mut text: String = open
        .iter()
        .take(MAX_ITEMS)
        .map(|item| line(item, &board.milestones))
        .collect();
    if open.len() > MAX_ITEMS {
        let _ = writeln!(text, "and {} more", open.len() - MAX_ITEMS);
    }
    text
}

fn line(item: &Item, milestones: &[Milestone]) -> String {
    let leads_to = milestones
        .iter()
        .find(|milestone| Some(milestone.id) == item.milestone_id);
    let leads_to = leads_to.map_or(String::new(), |milestone| {
        format!(", milestone \"{}\"", milestone.name)
    });
    format!(
        "#{} {} in {}: \"{}\"{leads_to}\n",
        item.number, item.kind, item.lane, item.title
    )
}

fn tool(name: &'static str, about: &'static str, required: &[&str], properties: Value) -> Tool {
    let schema = json!({"type": "object", "properties": properties, "required": required});
    let Value::Object(schema) = schema else {
        unreachable!("it is an object")
    };
    Tool::new(name, about, Arc::new(schema))
}

impl ServerHandler for Project {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build()).with_server_info(
            Implementation::new("persuader-workbench", env!("CARGO_PKG_VERSION")),
        )
    }

    async fn list_tools(
        &self,
        _: Option<PaginatedRequestParams>,
        _: RequestContext<RoleServer>,
    ) -> Result<ListToolsResult, ErrorData> {
        Ok(ListToolsResult::with_all_items(self.tools()))
    }

    async fn call_tool(
        &self,
        request: CallToolRequestParams,
        _: RequestContext<RoleServer>,
    ) -> Result<CallToolResponse, ErrorData> {
        let arguments = Value::Object(request.arguments.unwrap_or_default());
        let result = match self.call(&request.name, &arguments).await {
            Ok(text) => CallToolResult::success(vec![ContentBlock::text(text)]),
            Err(error) => CallToolResult::error(vec![ContentBlock::text(format!("{error:#}"))]),
        };
        Ok(result.into())
    }
}

/// The MCP server of a step. It ends when this is dropped.
pub struct Access {
    address: std::net::SocketAddr,
    token: String,
    is_open: Arc<AtomicBool>,
    serving: JoinHandle<()>,
}

impl Access {
    pub async fn open(project: Project) -> Result<Self> {
        let listener = TcpListener::bind("127.0.0.1:0")
            .await
            .context("could not open a port on this computer")?;
        let address = listener.local_addr()?;
        let token = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
        let is_open = Arc::new(AtomicBool::new(true));
        // A page in a browser has an origin, the agent has none.
        let config = StreamableHttpServerConfig::default()
            .with_legacy_session_mode(false)
            .with_json_response(true)
            .enforce_origin_validation();
        let service = StreamableHttpService::new(
            move || Ok(project.clone()),
            Arc::new(NeverSessionManager::default()),
            config,
        );
        let (expected, open) = (format!("Bearer {token}"), Arc::clone(&is_open));
        let guard = middleware::from_fn(move |request: Request, next: middleware::Next| {
            let given = request
                .headers()
                .get("authorization")
                .and_then(|value| value.to_str().ok());
            // A connection can outlive the step.
            let may = given == Some(&expected) && open.load(Ordering::SeqCst);
            async move {
                match may {
                    true => next.run(request).await,
                    false => StatusCode::UNAUTHORIZED.into_response(),
                }
            }
        });
        let router = Router::new().route_service("/mcp", service).layer(guard);
        let serving = tokio::spawn(async move {
            if let Err(error) = axum::serve(listener, router).await {
                eprintln!("the access to a project ended: {error}");
            }
        });
        Ok(Self {
            address,
            token,
            is_open,
            serving,
        })
    }

    /// As ACP wants it.
    pub fn entry(&self) -> Value {
        json!({
            "type": "http",
            "name": PROJECT_SERVER,
            "url": format!("http://{}/mcp", self.address),
            "headers": [{"name": "Authorization", "value": format!("Bearer {}", self.token)}],
        })
    }
}

impl Drop for Access {
    fn drop(&mut self) {
        self.is_open.store(false, Ordering::SeqCst);
        self.serving.abort();
    }
}

#[cfg(test)]
#[path = "tools_tests.rs"]
mod tests;

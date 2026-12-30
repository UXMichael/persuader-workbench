use super::*;
use std::sync::Mutex;

/// A made-up server with one board, which remembers what it was asked for.
#[derive(Default)]
struct Fake {
    calls: Mutex<Vec<(String, Value)>>,
    has_no_boards: bool,
    may_not_manage: bool,
    /// The title that the server refuses.
    refuses: Option<&'static str>,
}

fn id(number: u128) -> Uuid {
    Uuid::from_u128(number)
}

impl Fake {
    fn answer(&self, method: &str, path: &str, body: Option<Value>) -> Answer {
        let milestones = json!([
            {"id": id(20), "name": "Beta", "description": "Ten people use it", "due": "2027-03-31",
             "reached_at": null, "version": 4, "open": 1, "done": 0},
        ]);
        let item = |number: i64, title: &str, lane: &str, milestone: Option<Uuid>| {
            json!({"number": number, "kind": "user_story", "title": title, "description": "Why", "lane": lane,
                   "assignee_id": id(9), "assignee": "Ada", "milestone_id": milestone, "version": 3})
        };
        let fine = |body: Value| Answer { status: 200, body };
        let board = json!({
            "id": id(10), "name": "Web", "milestones": milestones,
            "items": [item(1, "Sign in", "backlog", Some(id(20))), item(2, "Old", "done", None),
                      item(3, "Search", "in_progress", None)],
        });
        let mut board = board;
        let search = &mut board["items"][2];
        search["priority"] = json!("must");
        search["agent"] = json!("Claude");
        search["attachments"] = json!(3);
        if method != "GET" {
            let body = body.unwrap_or_default();
            let refused = self.refuses.is_some_and(|title| body["title"] == title);
            let mut calls = self.calls.lock().unwrap();
            calls.push((format!("{method} {path}"), body));
            return match refused {
                true => Answer {
                    status: 422,
                    body: json!({"error": "refused", "message": "Too many"}),
                },
                false => fine(json!({"id": id(99), "number": 10 + calls.len()})),
            };
        }
        match path.split('/').skip(3).collect::<Vec<_>>()[..] {
            ["projects", _] => fine(json!({
                "name": "Shop", "description": "Sells\nthings", "manage": !self.may_not_manage,
                "teams": [{"id": id(30), "name": "Team"}],
                "boards": if self.has_no_boards { json!([]) } else {
                    json!([{"id": id(10), "name": "Web", "open": 2, "done": 1}])
                },
                "milestones": milestones,
            })),
            ["boards", _] => fine(board),
            ["boards", _, "items", "3", "attachments"] => fine(json!([
                {"id": id(40), "name": "Notes.md", "bytes": 1500, "author": null},
                {"id": id(41), "name": "shot.PNG", "bytes": 200, "author": null},
                {"id": id(42), "name": "letter.docx", "bytes": 200, "author": null},
            ])),
            ["boards", _, "items", "3", "attachments", file] if file == id(41).to_string() => {
                let mut content = std::io::Cursor::new(Vec::new());
                image::RgbImage::new(4, 3)
                    .write_to(&mut content, image::ImageFormat::Png)
                    .unwrap();
                fine(json!({"name": "shot.PNG", "content": STANDARD.encode(content.into_inner())}))
            }
            ["boards", _, "items", "3", "attachments", file, part] => {
                match (file == id(40).to_string(), part) {
                    (true, "text?") => fine(
                        json!({"total": 9, "from": 0, "text": "All ", "next": 4, "places": []}),
                    ),
                    (true, "text?from=4") => fine(
                        json!({"total": 9, "from": 4, "text": "of it", "next": null, "places": []}),
                    ),
                    (true, "text?find=a+%26+b") => fine(json!({
                        "total": 9, "from": 0, "text": "", "next": null, "places": [{"from": 2, "text": "a & b"}],
                    })),
                    _ => Answer {
                        status: 422,
                        body: json!({"error": "invalid"}),
                    },
                }
            }
            ["boards", _, "items", _, "comments"] => {
                fine(json!([{"author": null, "text": "Hm\nyes"}]))
            }
            _ => Answer {
                status: 404,
                body: json!({"error": "not_found"}),
            },
        }
    }

    fn project(self: &Arc<Self>, writes: bool) -> Project {
        let fake = Arc::clone(self);
        let send: Send = Arc::new(move |method, path, body| {
            let answer = fake.answer(method, &path, body);
            Box::pin(async move { Ok(answer) })
        });
        Project {
            id: id(1),
            agent: "Planner".into(),
            writes,
            send,
        }
    }

    fn calls(&self) -> Vec<(String, Value)> {
        std::mem::take(&mut self.calls.lock().unwrap())
    }
}

async fn fails(project: &Project, tool: &str, arguments: Value) -> String {
    format!("{:#}", project.call(tool, &arguments).await.unwrap_err())
}

#[tokio::test]
async fn an_agent_sees_boards_and_milestones() {
    let fake = Arc::new(Fake::default());
    let project = fake.project(false);
    assert_eq!(
        project.overview().await.unwrap(),
        "Project: Shop\n  Sells\n  things\n\nMilestones:\n- \"Beta\", due 2027-03-31\n  Ten people use it\n\nBoards:\n\
         - \"Web\", 2 open and 1 done work items\n  #3 user_story in in_progress: \"Search\", must, for Claude\n  \
         #1 user_story in backlog: \"Sign in\", milestone \"Beta\"\n"
    );
    let item = project
        .call("read_item", &json!({"board": "web", "number": "1"}))
        .await
        .unwrap();
    assert!(
        item.contains("Assigned to: Ada\n\nWhy\n\nComment of a former user:\n  Hm\n  yes\n"),
        "{item}"
    );
    let error = fails(&project, "read_board", json!({"board": "App"})).await;
    assert_eq!(error, "there is no board \"App\"; there are \"Web\"");

    let names: Vec<_> = project.tools().into_iter().map(|tool| tool.name).collect();
    assert_eq!(
        names,
        ["read_project", "read_board", "read_item", "read_attachment"]
    );
    // Also one that was not offered.
    let error = fails(&project, "create_board", json!({"name": "New"})).await;
    assert!(error.contains("no tool"), "{error}");
    assert!(fake.calls().is_empty());
}

#[tokio::test]
async fn a_new_project_gets_a_board() {
    let fake = Arc::new(Fake {
        has_no_boards: true,
        ..Fake::default()
    });
    let project = fake.project(true);
    assert!(
        project
            .overview()
            .await
            .unwrap()
            .contains("none yet; create one")
    );
    let text = project
        .call("create_board", &json!({"name": " App "}))
        .await
        .unwrap();
    assert_eq!(text, "Created the board \"App\" for the team \"Team\".");
    let path = format!("POST /api/v1/projects/{}/boards", id(1));
    assert_eq!(
        fake.calls(),
        [(path, json!({"name": "App", "team_id": id(30)}))]
    );

    let fake = Arc::new(Fake {
        may_not_manage: true,
        ..Fake::default()
    });
    let project = fake.project(true);
    let error = fails(&project, "create_board", json!({"name": "App"})).await;
    assert!(error.contains("may not create boards"), "{error}");
    let text = project
        .call("create_board", &json!({"name": "WEB"}))
        .await
        .unwrap();
    assert!(text.contains("exists already"), "{text}");
    assert!(fake.calls().is_empty());
}

#[tokio::test]
async fn work_items_and_milestones_are_created_once() {
    let fake = Arc::new(Fake::default());
    let project = fake.project(true);
    let items = json!([
        {"title": "sign in"},
        {"title": "Pay", "description": "With a card", "kind": "Story", "milestone": "beta"},
        {"title": "Old", "kind": "bug", "lane": "In Progress"},
    ]);
    let text = project
        .call("create_items", &json!({"board": "Web", "items": items}))
        .await
        .unwrap();
    // One that is done does not count.
    assert_eq!(
        text,
        "Board \"Web\":\n- \"sign in\" exists already as #1\n- created #11 \"Pay\"\n- created #12 \"Old\"\n"
    );
    let calls = fake.calls();
    assert_eq!(calls[0].0, format!("POST /api/v1/boards/{}/items", id(10)));
    let pay = json!({"kind": "user_story", "title": "Pay", "description": "With a card", "assignee_id": null,
                     "milestone_id": id(20), "lane": "backlog"});
    assert_eq!(calls[0].1, pay);
    assert_eq!(
        (&calls[1].1["kind"], &calls[1].1["lane"]),
        (&json!("bug"), &json!("in_progress"))
    );

    let milestones =
        json!([{"name": "BETA"}, {"name": "Launch", "due": "2027-05-01"}, {"name": "launch"}]);
    // As a text, which some models send.
    let text = project
        .call(
            "create_milestones",
            &json!({"milestones": milestones.to_string()}),
        )
        .await
        .unwrap();
    assert_eq!(
        text,
        "- \"BETA\" exists already\n- created \"Launch\"\n- \"launch\" exists already\n"
    );
    assert_eq!(
        fake.calls()[0].1,
        json!({"name": "Launch", "description": "", "due": "2027-05-01", "reached": false})
    );
}

#[tokio::test]
async fn a_mistake_creates_nothing_and_a_refusal_says_what_was_created() {
    let fake = Arc::new(Fake {
        refuses: Some("Two"),
        ..Fake::default()
    });
    let project = fake.project(true);
    let create = |items: Value| json!({"board": "Web", "items": items});
    for (items, reason) in [
        (
            json!([{"title": "One"}, {"title": "Two", "milestone": "Gamma"}]),
            "no milestone \"Gamma\"",
        ),
        (
            json!([{"title": "One"}, {"title": "Two", "lane": "done"}]),
            "only the user",
        ),
        (
            json!([{"title": "One"}, {"title": "Two", "kind": "wish"}]),
            "the kind is one of",
        ),
        (json!([]), "empty"),
        (json!("many"), "`items` is not as described"),
    ] {
        let error = fails(&project, "create_items", create(items)).await;
        assert!(error.contains(reason), "{error}");
    }
    let error = fails(
        &project,
        "create_milestones",
        json!({"milestones": [{"name": "A"}, {"name": "B", "due": "soon"}]}),
    );
    assert!(error.await.contains("`soon` is no date"));
    assert!(fake.calls().is_empty());

    let error = fails(
        &project,
        "create_items",
        create(json!([{"title": "One"}, {"title": "Two"}, {"title": "Three"}])),
    );
    assert_eq!(
        error.await,
        "could not create \"Two\": a plugin of the server refuses it: Too many\nBefore that:\n- created #11 \"One\"\n\
         Nothing after it was created."
    );
}

#[tokio::test]
async fn changes_keep_the_rest_and_done_stays_with_the_user() {
    let fake = Arc::new(Fake::default());
    let project = fake.project(true);
    let item = |more: Value| {
        let mut arguments = json!({"board": "Web", "number": 1});
        arguments
            .as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        arguments
    };
    project
        .call("update_item", &item(json!({"title": "Log in"})))
        .await
        .unwrap();
    project
        .call("update_item", &item(json!({"milestone": ""})))
        .await
        .unwrap();
    project
        .call("comment_item", &item(json!({"text": "Too big?"})))
        .await
        .unwrap();
    project
        .call("move_item", &item(json!({"lane": "ready"})))
        .await
        .unwrap();
    project
        .call("update_milestone", &json!({"milestone": "Beta", "due": ""}))
        .await
        .unwrap();
    let calls = fake.calls();
    let kept = json!({"kind": "user_story", "title": "Log in", "description": "Why", "assignee_id": id(9),
                      "milestone_id": id(20), "version": 3});
    assert_eq!(
        calls[0],
        (format!("PUT /api/v1/boards/{}/items/1", id(10)), kept)
    );
    assert_eq!(calls[1].1["milestone_id"], Value::Null);
    assert_eq!(calls[2].1, json!({"text": "[Planner] Too big?"}));
    assert_eq!(calls[3].1, json!({"lane": "ready", "before": null}));
    let beta = json!({"name": "Beta", "description": "Ten people use it", "due": null, "reached": false, "version": 4});
    assert_eq!(
        calls[4],
        (format!("PUT /api/v1/milestones/{}", id(20)), beta)
    );

    assert!(
        fails(&project, "move_item", item(json!({"lane": "Done"})))
            .await
            .contains("only the user")
    );
    let error = fails(
        &project,
        "move_item",
        json!({"board": "Web", "number": 2, "lane": "ready"}),
    )
    .await;
    assert!(error.contains("only the user takes it up again"), "{error}");
    assert!(fake.calls().is_empty());
}

#[tokio::test]
async fn attachments_are_read_piece_by_piece() {
    let fake = Arc::new(Fake::default());
    let project = fake.project(true);
    let item = json!({"board": "Web", "number": 3});
    let text = project.call("read_item", &item).await.unwrap();
    assert!(text.contains("Assigned to: Claude"), "{text}");
    assert!(
        text.contains("- \"Notes.md\", 2 KB\n- \"shot.PNG\", 1 KB\n"),
        "{text}"
    );

    let read = async |more: Value| {
        let mut arguments = item.clone();
        arguments
            .as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        let answer = project.answer("read_attachment", &arguments).await;
        serde_json::to_value(answer).unwrap()
    };
    let text = |answer: Value| answer["content"][0]["text"].as_str().unwrap().to_owned();
    assert_eq!(
        text(read(json!({"name": "notes.md"})).await),
        "\"Notes.md\", 9 characters of text, 0 to 4:\nAll \n\nThere is more; go on with `from` = 4."
    );
    assert_eq!(
        text(read(json!({"name": "Notes.md", "from": 4})).await),
        "\"Notes.md\", 9 characters of text, 4 to 9:\nof it"
    );
    assert!(
        text(read(json!({"name": "Notes.md", "find": "a & b"})).await)
            .ends_with("From character 2:\na & b")
    );
    let picture = read(json!({"name": "shot.png"})).await;
    assert_eq!(
        (
            &picture["content"][0]["type"],
            &picture["content"][0]["mimeType"]
        ),
        (&json!("image"), &json!("image/png"))
    );
    let unreadable = read(json!({"name": "letter.docx"})).await;
    assert_eq!(unreadable["isError"], true);
    assert!(text(unreadable).contains("no text that the server can read"));
    assert!(text(read(json!({"name": "x"})).await).contains("no attachment \"x\"; there are"));

    let mut new = item.clone();
    new["name"] = json!("result.md");
    new["text"] = json!("Hi");
    project.call("add_attachment", &new).await.unwrap();
    let path = format!("POST /api/v1/boards/{}/items/3/attachments", id(10));
    assert_eq!(
        fake.calls(),
        [(path, json!({"name": "result.md", "content": "SGk="}))]
    );
}

#[tokio::test]
async fn priorities_and_programs_are_sent_only_when_given() {
    let fake = Arc::new(Fake::default());
    let project = fake.project(true);
    let update = async |more: Value| {
        let mut arguments = json!({"board": "Web", "number": 1});
        arguments
            .as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        project.call("update_item", &arguments).await.unwrap();
        fake.calls().remove(0).1
    };
    let sent = update(json!({"priority": "Won't", "agent": "Claude"})).await;
    assert_eq!(
        (&sent["priority"], &sent["agent"], &sent["assignee_id"]),
        (&json!("wont"), &json!("Claude"), &Value::Null)
    );
    // Without a program the person stays.
    let sent = update(json!({"priority": "", "agent": ""})).await;
    assert_eq!(
        (&sent["priority"], &sent["agent"], &sent["assignee_id"]),
        (&Value::Null, &Value::Null, &json!(id(9)))
    );
    let items = json!([{"title": "Pay", "priority": "must", "agent": "Claude"}]);
    project
        .call("create_items", &json!({"board": "Web", "items": items}))
        .await
        .unwrap();
    let sent = fake.calls().remove(0).1;
    assert_eq!(
        (&sent["priority"], &sent["agent"]),
        (&json!("must"), &json!("Claude"))
    );
    let error = fails(
        &project,
        "create_items",
        json!({"board": "Web", "items": [{"title": "Pay", "priority": "high"}]}),
    );
    assert!(error.await.contains("the priority is one of must, should"));
}

/// Sends an MCP request by hand and gives the whole answer.
async fn post(access: &Access, token: &str, more: &str, body: Value) -> String {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let body = body.to_string();
    let Ok(mut stream) = tokio::net::TcpStream::connect(access.address).await else {
        return "closed".into();
    };
    let request = format!(
        "POST /mcp HTTP/1.1\r\nHost: {}\r\nAuthorization: Bearer {token}\r\nContent-Type: application/json\r\n\
         Accept: application/json, text/event-stream\r\nConnection: close\r\nContent-Length: {}\r\n{more}\r\n{body}",
        access.address,
        body.len()
    );
    let mut answer = String::new();
    if stream.write_all(request.as_bytes()).await.is_ok() {
        let _ = stream.read_to_string(&mut answer).await;
    }
    answer
}

#[tokio::test]
async fn only_the_agent_of_the_step_gets_in() {
    let fake = Arc::new(Fake::default());
    let access = Access::open(fake.project(false)).await.unwrap();
    let entry = access.entry();
    assert_eq!(entry["name"], "project");
    assert!(
        entry["url"]
            .as_str()
            .unwrap()
            .starts_with("http://127.0.0.1:")
    );
    let call = json!({"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                      "params": {"name": "read_project", "arguments": {}}});
    let answer = post(&access, &access.token, "", call.clone()).await;
    assert!(
        answer.starts_with("HTTP/1.1 200") && answer.contains("Sign in"),
        "{answer}"
    );
    let answer = post(&access, "guessed", "", call.clone()).await;
    assert!(answer.starts_with("HTTP/1.1 401"), "{answer}");
    // A page in a browser.
    let answer = post(
        &access,
        &access.token,
        "Origin: https://evil.example\r\n",
        call,
    )
    .await;
    assert!(answer.starts_with("HTTP/1.1 403"), "{answer}");

    let address = access.address;
    drop(access);
    tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    assert!(tokio::net::TcpStream::connect(address).await.is_err());
}

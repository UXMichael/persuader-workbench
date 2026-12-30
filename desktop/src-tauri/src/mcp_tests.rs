use super::*;
use persuader_client::Answer;

fn id(number: u128) -> Uuid {
    Uuid::from_u128(number)
}

/// A server with two projects that have a board of the same name.
fn desk() -> Desk {
    let send: Send = Arc::new(|method, path, _| {
        let boards = json!([{"id": id(10), "name": "Web", "open": 2, "done": 1}]);
        let project = |number: u128, name: &str| json!({"id": id(number), "name": name, "teams": [], "boards": boards, "manage": true});
        let work = |number: i64, title: &str, priority: Value| {
            json!({"project": {"id": id(1), "name": "Shop"}, "board": {"id": id(10), "name": "Web"}, "number": number,
                   "kind": "task", "title": title, "lane": "ready", "priority": priority, "attachments": number})
        };
        let body = match (method, &*path) {
            ("GET", "/api/v1/projects") => json!([project(1, "Shop"), project(2, "Office")]),
            ("GET", "/api/v1/work?agent=Claude") => json!([
                work(1, "Later", json!("wont")),
                work(0, "Some day", Value::Null),
                work(2, "Now", json!("must")),
            ]),
            ("GET", path) if path == format!("/api/v1/projects/{}", id(2)) => project(2, "Office"),
            ("GET", _) => json!({"id": id(10), "name": "Web", "items": []}),
            _ => Value::Null,
        };
        let status = if body.is_null() { 404 } else { 200 };
        Box::pin(async move { Ok(Answer { status, body }) })
    });
    Desk { send }
}

/// Talks to it as Claude Desktop does: a message per line.
async fn talk(requests: &[Value]) -> Vec<Value> {
    use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
    let (own, other) = tokio::io::duplex(1 << 20);
    let serving = tokio::spawn(async move {
        let service = desk().serve(tokio::io::split(other)).await.unwrap();
        let _ = service.waiting().await;
    });
    let (reader, mut writer) = tokio::io::split(own);
    let mut lines = BufReader::new(reader).lines();
    let hello = json!({"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": {
        "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "test", "version": "1"},
    }});
    let mut answers = Vec::new();
    let ready = json!({"jsonrpc": "2.0", "method": "notifications/initialized"});
    for request in [&hello, &ready].into_iter().chain(requests) {
        writer
            .write_all(format!("{request}\n").as_bytes())
            .await
            .unwrap();
        if request.get("id").is_some() {
            let line = lines.next_line().await.unwrap().unwrap();
            answers.push(serde_json::from_str(&line).unwrap());
        }
    }
    drop((lines, writer));
    serving.abort();
    answers
}

fn call(id: i64, name: &str, arguments: Value) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "method": "tools/call", "params": {"name": name, "arguments": arguments}})
}

#[tokio::test]
async fn a_program_finds_its_work_in_all_projects() {
    let answers = talk(&[
        json!({"jsonrpc": "2.0", "id": 1, "method": "tools/list"}),
        call(2, "my_work", json!({})),
        call(3, "list_projects", json!({})),
        call(4, "read_project", json!({"project": "office"})),
        call(5, "read_board", json!({"project": "Bank", "board": "Web"})),
        call(6, "read_board", json!({"board": "Web"})),
    ])
    .await;
    assert!(
        answers[0]["result"]["instructions"]
            .as_str()
            .unwrap()
            .contains("my_work")
    );

    let tools = answers[1]["result"]["tools"].as_array().unwrap();
    let names: Vec<_> = tools
        .iter()
        .map(|tool| tool["name"].as_str().unwrap())
        .collect();
    assert!(
        names.starts_with(&["my_work", "list_projects", "read_project"]),
        "{names:?}"
    );
    assert!(!names.iter().any(|name| name.contains("delete")));
    for tool in &tools[2..] {
        assert_eq!(tool["inputSchema"]["required"][0], "project", "{tool}");
        assert!(tool["inputSchema"]["properties"]["project"].is_object());
        let name = tool["name"].as_str().unwrap();
        assert_eq!(
            tool["annotations"]["readOnlyHint"] == true,
            name.starts_with("read_"),
            "{name}"
        );
    }

    let text = |answer: &Value| {
        answer["result"]["content"][0]["text"]
            .as_str()
            .unwrap()
            .to_owned()
    };
    let work = text(&answers[2]);
    let lines: Vec<_> = work.lines().collect();
    assert_eq!(
        lines[0],
        "- project \"Shop\", board \"Web\", #2 task in ready: \"Now\", must, 2 attachments"
    );
    assert!(
        lines[1].contains("Some day") && lines[2].contains("Later"),
        "{work}"
    );
    assert!(text(&answers[3]).contains("Project \"Office\"\n- board \"Web\", 2 open"));
    assert!(text(&answers[4]).starts_with("Project: Office"));
    assert_eq!(answers[5]["result"]["isError"], true);
    assert_eq!(
        text(&answers[5]),
        "there is no project \"Bank\"; there are \"Shop\", \"Office\""
    );
    assert_eq!(text(&answers[6]), "`project` is missing");
}

#[test]
fn the_program_is_started_for_a_server_only_with_the_option() {
    let start = |arguments: &[&str]| {
        let all = ["persuader-desktop"].iter().chain(arguments);
        wanted(
            all.map(|argument| (*argument).to_owned())
                .collect::<Vec<_>>()
                .into_iter(),
        )
    };
    assert!(start(&[]).is_none());
    assert!(start(&["https://boards.example.com", "--mcp"]).is_none());
    assert!(start(&["--mcp"]).unwrap().is_err());
    assert!(
        start(&["--mcp", "http://boards.example.com"])
            .unwrap()
            .is_err()
    );
    let url = start(&["--mcp", "https://boards.example.com"])
        .unwrap()
        .unwrap();
    assert_eq!(url.as_str(), "https://boards.example.com/");
}

#[test]
fn the_entry_is_json_that_claude_desktop_reads() {
    let url = Url::parse("https://boards.example.com/").unwrap();
    let program = r"C:\Program Files\persuader\persuader-desktop.exe";
    let read = |state| serde_json::from_str::<Value>(&entry(program, &url, state)).unwrap();
    let server = &read(None)["mcpServers"]["persuader"];
    assert_eq!(
        *server,
        json!({"command": program, "args": ["--mcp", "https://boards.example.com/"]})
    );
    assert_eq!(
        read(Some("/state"))["mcpServers"]["persuader"]["env"]["PERSUADER_STATE_DIR"],
        "/state"
    );
}

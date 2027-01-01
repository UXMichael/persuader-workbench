//! Which providers there are and which models one of them offers, for the model
//! library. This asks the servers itself instead of the agent, because a model
//! has to be chosen before the agent can start.

use persuader_models::config::LlmConfig;
use persuader_models::{list, providers};
use serde::Serialize;
use std::time::Duration;

/// The user waits for the list, so a server gets less time than for an answer.
const TIMEOUT: Duration = Duration::from_secs(15);
const CONNECT_TIMEOUT_SECS: u64 = 5;

/// A provider that is chosen with the model prefix `<name>/`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Provider {
    name: String,
    label: String,
    /// It has no address that fits everybody, so a profile has to name one.
    needs_address: bool,
}

/// The providers of chat models.
#[tauri::command]
pub fn list_providers() -> Vec<Provider> {
    let mut all: Vec<Provider> = providers::all()
        .iter()
        .map(|provider| Provider {
            name: provider.name.clone(),
            label: provider.label.clone(),
            needs_address: provider.base_url.is_none(),
        })
        .collect();
    all.sort_by_key(|provider| provider.label.to_lowercase());
    all
}

/// The models the provider of `config` offers, `None` if it has no list of them.
pub async fn models(mut config: LlmConfig) -> Result<Option<Vec<String>>, String> {
    config.connect_timeout_secs = Some(CONNECT_TIMEOUT_SECS);
    tokio::time::timeout(TIMEOUT, list::models(&config.model, &config))
        .await
        .map_err(|_| "the server did not answer in time".to_string())?
        .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    /// A server that gives every request the same answer. Returns its URL and
    /// the first request it gets.
    async fn server(status: &str, body: Value) -> (String, tokio::task::JoinHandle<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/v1", listener.local_addr().unwrap());
        let body = body.to_string();
        let reply = format!(
            "HTTP/1.1 {status}\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}",
            body.len()
        );
        let request = tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.unwrap();
            let mut request = Vec::new();
            while !request.ends_with(b"\r\n\r\n") {
                request.push(stream.read_u8().await.unwrap());
            }
            stream.write_all(reply.as_bytes()).await.unwrap();
            stream.shutdown().await.unwrap();
            String::from_utf8(request).unwrap().to_lowercase()
        });
        (url, request)
    }

    fn config(value: Value) -> LlmConfig {
        serde_json::from_value(value).unwrap()
    }

    #[test]
    fn only_providers_that_can_chat_are_offered() {
        let providers = list_providers();
        let has = |name: &str| providers.iter().any(|provider| provider.name == name);
        assert!(has("openai") && has("anthropic") && has("ollama") && has("lemonade"));
        let needs = |name: &str| {
            providers
                .iter()
                .any(|it| it.name == name && it.needs_address)
        };
        assert!(needs("bedrock") && !needs("openai") && !needs("ollama"));
        assert!(!has("tavily") && !has("voyage") && !has("azure_ai/agents"));
    }

    #[tokio::test]
    async fn models_are_listed_by_a_server_and_by_a_custom_provider() {
        let list = json!({"object": "list", "data": [{"id": "b"}, {"id": "A"}, {"id": "b"}]});
        let expected = Ok(Some(vec!["A".to_string(), "b".to_string()]));

        let (url, request) = server("200 OK", list.clone()).await;
        let local = json!({"model": "lemonade/", "base_url": url, "api_key": "secret"});
        assert_eq!(models(config(local)).await, expected);
        let request = request.await.unwrap();
        assert!(request.starts_with("get /v1/models "), "{request}");
        assert!(
            request.contains("authorization: bearer secret"),
            "{request}"
        );

        let (url, request) = server("200 OK", list).await;
        let custom = json!({
            "model": "mine/",
            "api_key": "secret",
            "providers": [{"name": "mine", "base_url": url, "model_prefixes": ["mine/"]}],
        });
        assert_eq!(models(config(custom)).await, expected);
        assert!(request.await.unwrap().starts_with("get /v1/models "));
    }

    #[tokio::test]
    async fn a_missing_list_is_no_error_but_a_refused_key_is() {
        let ask = |url: String| {
            models(config(
                json!({"model": "openai/", "base_url": url, "api_key": "secret"}),
            ))
        };
        let (url, _) = server("404 Not Found", json!({"error": {"message": "no"}})).await;
        assert_eq!(ask(url).await, Ok(None));
        let (url, _) = server("200 OK", json!({"object": "list", "data": []})).await;
        assert_eq!(ask(url).await, Ok(None));
        let (url, _) = server("401 Unauthorized", json!({"error": {"message": "bad key"}})).await;
        let error = ask(url).await.unwrap_err();
        assert!(error.contains("bad key"), "{error}");
    }
}

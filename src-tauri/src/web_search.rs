//! SearXNG JSON search. Only the user-configured endpoint is contacted.
use crate::{ollama::StreamRegistry, provider_core::cancelled};
use futures_util::future::{select, Either};
use reqwest::{Client, Url};
use serde::Serialize;
use serde_json::Value;
use std::{collections::HashSet, sync::{Arc, atomic::{AtomicBool, Ordering}}, time::Duration};
use tauri::State;

#[derive(Debug, Serialize)]
pub struct WebSource { title: String, url: String, snippet: String }

fn search_url(endpoint: &str) -> Result<Url, String> {
    let mut url = Url::parse(endpoint).map_err(|_| "Invalid SearXNG URL.".to_string())?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if !(url.scheme() == "https" || (local && url.scheme() == "http")) ||
        url.host_str().is_none() || !url.username().is_empty() || url.password().is_some() ||
        url.query().is_some() || url.fragment().is_some() {
        return Err("Use a HTTPS SearXNG URL, or a local HTTP server.".into());
    }
    let path = url.path().trim_end_matches('/').to_string();
    if !path.ends_with("/search") { url.set_path(&format!("{path}/search")); }
    Ok(url)
}
fn clean(value: &Value, max: usize) -> String {
    value.as_str().unwrap_or("").chars().filter(|c| !c.is_control()).take(max).collect()
}
fn parse_results(value: Value, limit: usize) -> Result<Vec<WebSource>, String> {
    let rows = value.get("results").and_then(Value::as_array).ok_or("Search response has no results list.")?;
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for row in rows.iter().take(100) {
        let raw = row["url"].as_str().unwrap_or("");
        if raw.len() > 1500 { continue; }
        let Ok(url) = Url::parse(raw) else { continue; };
        if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none() ||
            !url.username().is_empty() || url.password().is_some() { continue; }
        let url = url.to_string();
        if !seen.insert(url.clone()) { continue; }
        out.push(WebSource { title: clean(&row["title"], 180), url, snippet: clean(&row["content"], 500) });
        if out.len() >= limit { break; }
    }
    Ok(out)
}

async fn search(endpoint: &str, query: &str, limit: usize) -> Result<Vec<WebSource>, String> {
    let url = search_url(endpoint)?;
    if query.trim().is_empty() || query.chars().count() > 300 || query.chars().any(char::is_control) { return Err("Invalid search query.".into()); }
    let client = Client::builder().timeout(Duration::from_secs(30)).connect_timeout(Duration::from_secs(8))
        .redirect(reqwest::redirect::Policy::none()).no_proxy().build().map_err(|_| "Could not initialize web search.")?;
    let mut response = client.post(url).form(&[("q", query), ("format", "json")]).send().await.map_err(|_| "Could not reach the search service.")?;
    if !response.status().is_success() {
        return Err(format!("Search service returned HTTP {}. Check that SearXNG JSON search is enabled.", response.status()));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "Could not read search results.")? {
        if bytes.len() + chunk.len() > 1024 * 1024 { return Err("Search response exceeded 1 MB.".into()); }
        bytes.extend_from_slice(&chunk);
    }
    let value = serde_json::from_slice(&bytes).map_err(|_| "Search service did not return valid JSON.")?;
    parse_results(value, limit.clamp(1, 8))
}

#[tauri::command]
pub async fn web_search(request_id: String, endpoint: String, query: String, limit: usize, registry: State<'_, StreamRegistry>) -> Result<Vec<WebSource>, String> {
    let flag = Arc::new(AtomicBool::new(false));
    registry.register(&request_id, flag.clone());
    let result = if flag.load(Ordering::Relaxed) { Err("Search cancelled.".into()) } else {
        match select(Box::pin(search(&endpoint, &query, limit)), Box::pin(cancelled(&flag))).await {
            Either::Left((result, _)) => result,
            Either::Right(_) => Err("Search cancelled.".into()),
        }
    };
    registry.remove(&request_id);
    result
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn endpoint_is_restricted_and_no_query_is_preconfigured() {
        assert_eq!(search_url("http://127.0.0.1:8080").unwrap().as_str(), "http://127.0.0.1:8080/search");
        assert_eq!(search_url("https://example.org/searx/search").unwrap().as_str(), "https://example.org/searx/search");
        for bad in ["http://example.org", "file:///test", "https://user:pass@example.org", "https://example.org?q=secret"] {
            assert!(search_url(bad).is_err());
        }
    }
    #[tokio::test]
    async fn search_calls_configured_endpoint_with_form_data() {
        use tokio::{net::TcpListener, io::{AsyncReadExt, AsyncWriteExt}};
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut request = Vec::new();
            let mut buffer = [0; 1024];
            loop {
                let read = socket.read(&mut buffer).await.unwrap();
                if read == 0 { break; }
                request.extend_from_slice(&buffer[..read]);
                if String::from_utf8_lossy(&request).contains("format=json") { break; }
            }
            let request = String::from_utf8_lossy(&request);
            assert!(request.starts_with("POST /search HTTP/1.1"));
            assert!(request.contains("q=public+query&format=json"));
            let body = r#"{"results":[{"url":"https://example.org","title":"Example","content":"Result"}]}"#;
            let response = format!("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}", body.len(), body);
            socket.write_all(response.as_bytes()).await.unwrap();
        });
        let result = search(&format!("http://{address}"), "public query", 3).await.unwrap();
        assert_eq!(result[0].title, "Example");
        server.await.unwrap();
    }
    #[test]
    fn results_are_bounded_and_deduplicated() {
        let data = serde_json::json!({"results":[{"url":"javascript:alert(1)"},{"url":"https://a.example","title":"A","content":"abc"},{"url":"https://a.example"},{"url":"https://b.example","title":"B"}]});
        let rows = parse_results(data, 2).unwrap();
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].snippet, "abc");
        assert_eq!(rows[1].title, "B");
    }
}

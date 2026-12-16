use reqwest::Client;
use serde::Serialize;

#[derive(Serialize)]
pub struct WebSearchResult { title: String, url: String, snippet: String }
fn field<'a>(v: &'a serde_json::Value, key: &str) -> &'a str { v.get(key).and_then(|x| x.as_str()).unwrap_or("") }
fn collect(v: &serde_json::Value, out: &mut Vec<WebSearchResult>) {
    if let Some(items) = v.as_array() {
        for item in items {
            if item.get("Topics").is_some() { collect(&item["Topics"], out); continue; }
            let raw = field(item, "Text"); let url = field(item, "FirstURL");
            if !raw.is_empty() && url.starts_with("https://") {
                let mut p = raw.splitn(2, " - ");
                out.push(WebSearchResult { title: p.next().unwrap_or("Result").to_string(), snippet: p.next().unwrap_or(raw).to_string(), url: url.to_string() });
            }
        }
    }
}
#[tauri::command]
pub async fn web_search(query: String) -> Result<Vec<WebSearchResult>, String> {
    let query = query.trim();
    if query.is_empty() || query.len() > 500 { return Err("Enter a search query of up to 500 characters.".into()); }
    let client = Client::builder().timeout(std::time::Duration::from_secs(12)).user_agent("Prometheus Desktop").build().map_err(|e| e.to_string())?;
    let response = client.get("https://api.duckduckgo.com/").query(&[("q", query), ("format", "json"), ("no_html", "1"), ("skip_disambig", "1")]).send().await.map_err(|e| format!("Could not reach search: {e}"))?.error_for_status().map_err(|e| format!("Search returned an error: {e}"))?;
    let data: serde_json::Value = response.json().await.map_err(|e| format!("Invalid search response: {e}"))?;
    let mut out = Vec::new();
    let abstract_text = field(&data, "AbstractText"); let abstract_url = field(&data, "AbstractURL");
    if !abstract_text.is_empty() && abstract_url.starts_with("https://") {
        let heading = field(&data, "Heading");
        out.push(WebSearchResult { title: if heading.is_empty() { query.to_string() } else { heading.to_string() }, url: abstract_url.to_string(), snippet: abstract_text.to_string() });
    }
    collect(&data["Results"], &mut out); collect(&data["RelatedTopics"], &mut out);
    out.truncate(8); Ok(out)
}

//! Bounded Streamable HTTP MCP connector client. Credentials never leave Rust except
//! as an Authorization header to the explicitly configured origin. No subprocesses.
use crate::{ollama::StreamRegistry, provider_core::cancelled};
use futures_util::future::{select, Either};
use reqwest::{Client, Url, Response};
use serde::Serialize;
use serde_json::{json, Value};
use std::{sync::{Arc, atomic::{AtomicBool, Ordering}}, time::Duration};
use tauri::State;

const GITHUB: &str = "https://api.githubcopilot.com/mcp/";
const PROTOCOL: &str = "2025-06-18";
const MAX_BODY: usize = 1024 * 1024;
const MAX_TOOLS: usize = 24;
const GITHUB_READ_TOOLS: &[&str] = &["get_me", "search_repositories", "get_file_contents", "list_commits",
    "get_commit", "list_branches", "list_issues", "search_issues", "issue_read", "list_pull_requests",
    "search_pull_requests", "pull_request_read"];

fn endpoint(kind: &str, address: &str, local_only: bool) -> Result<Url, String> {
    if !matches!(kind, "github" | "mcp") || address.len() > 200 { return Err("Invalid connector configuration.".into()); }
    let url = Url::parse(address).map_err(|_| "Invalid MCP endpoint.")?;
    // Literal loopback only; don't trust a hostname that could resolve off-device.
    let local = matches!(url.host_str(), Some("127.0.0.1" | "[::1]" | "localhost"));
    if !(url.scheme() == "https" || (local && url.scheme() == "http")) ||
        url.host_str().is_none() || !url.username().is_empty() || url.password().is_some() ||
        url.query().is_some() || url.fragment().is_some() {
        return Err("Use HTTPS, or HTTP on localhost, without embedded credentials or query parameters.".into());
    }
    if kind == "github" && url.as_str() != GITHUB { return Err("GitHub must use its official MCP endpoint.".into()); }
    // Localhost can itself forward data; local-only blocks all MCP connectors, even local servers.
    if local_only { return Err("Connectors are disabled in local-only tools mode.".into()); }
    Ok(url)
}

fn credential(kind: &str, url: &Url) -> Result<keyring::Entry, String> {
    keyring::Entry::new("Prometheus", &format!("connector:{kind}:{}", url.as_str()))
        .map_err(|_| "Could not open the operating system credential store.".into())
}
fn read_token(kind: &str, url: &Url) -> Result<Option<String>, String> {
    match credential(kind, url)?.get_password() {
        Ok(v) => Ok(Some(v)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(_) => Err("Could not read the connector credential.".into()),
    }
}
fn check_token(token: &str) -> Result<(), String> {
    if token.is_empty() || token.len() > 4096 || token.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("Enter a valid bearer token without spaces.".into());
    }
    Ok(())
}

#[derive(Clone, Debug, Serialize)]
pub struct ToolInfo { name: String, description: String, schema: Value }

fn safe_name(s: &str) -> bool {
    !s.is_empty() && s.len() <= 64 && s.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-' | b'.'))
}
fn bounded_text(s: &str, max: usize) -> String {
    s.chars().filter(|c| !c.is_control()).take(max).collect()
}
fn catalog(kind: &str, result: &Value) -> Result<Vec<ToolInfo>, String> {
    let list = result["tools"].as_array().ok_or("MCP server did not return a tool list.")?;
    let mut tools = Vec::new();
    for tool in list.iter().take(200) {
        let name = tool["name"].as_str().unwrap_or("");
        if !safe_name(name) || (kind == "github" && !GITHUB_READ_TOOLS.contains(&name)) { continue; }
        let schema = &tool["inputSchema"];
        if schema["type"] != "object" || !schema.is_object() || schema.to_string().len() > 10000 { continue; }
        if tools.iter().any(|t: &ToolInfo| t.name == name) { continue; }
        tools.push(ToolInfo { name: name.into(), description: bounded_text(tool["description"].as_str().unwrap_or(""), 380), schema: schema.clone() });
        if tools.len() >= MAX_TOOLS { break; }
    }
    Ok(tools)
}
fn validate_arguments(schema: &Value, arguments: &Value) -> Result<(), String> {
    let args = arguments.as_object().ok_or("Tool arguments must be an object.")?;
    if arguments.to_string().len() > 1800 || args.len() > 24 { return Err("Tool arguments exceed the allowed size.".into()); }
    let empty = serde_json::Map::new();
    let properties = schema["properties"].as_object().unwrap_or(&empty);
    if let Some(required) = schema["required"].as_array() {
        for key in required {
            let k = key.as_str().ok_or("Invalid tool schema.")?;
            if !args.contains_key(k) { return Err("Required tool argument missing.".into()); }
        }
    }
    for (key, value) in args {
        let p = properties.get(key).ok_or("Unknown tool argument.")?;
        let valid = match p["type"].as_str() {
            Some("string") => value.is_string(),
            Some("integer") => value.is_i64() || value.is_u64(),
            Some("number") => value.is_number(),
            Some("boolean") => value.is_boolean(),
            Some("array") => value.is_array(),
            Some("object") => value.is_object(),
            Some("null") => value.is_null(),
            _ => false,
        };
        if !valid || p["enum"].as_array().is_some_and(|e| !e.contains(value)) {
            return Err("Tool argument does not match the advertised schema.".into());
        }
    }
    Ok(())
}

fn rpc_value(value: Value, id: u64) -> Result<Option<Value>, String> {
    if value["jsonrpc"] != "2.0" || value["id"].as_u64() != Some(id) { return Ok(None); }
    if value.get("error").is_some() { return Err("The MCP server rejected this request.".into()); }
    value.get("result").cloned().map(Some).ok_or("Invalid MCP response.".into())
}
async fn rpc_response(mut response: Response, id: u64) -> Result<Value, String> {
    let sse = response.headers().get("content-type").and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.starts_with("text/event-stream"));
    let mut bytes = Vec::new();
    let mut total = 0usize;
    while let Some(chunk) = response.chunk().await.map_err(|_| "Could not read MCP response.")? {
        total += chunk.len();
        if total > MAX_BODY { return Err("MCP response exceeded 1 MB.".into()); }
        bytes.extend_from_slice(&chunk);
        if sse {
            // Complete SSE events only, handling both CRLF and LF independently of chunk boundaries.
            loop {
                // Normalize one complete event by locating a blank line. Do not consume a partial event.
                let end = bytes.windows(2).position(|w| w == b"\n\n").map(|p| (p,2))
                    .into_iter().chain(bytes.windows(4).position(|w| w == b"\r\n\r\n").map(|p| (p,4))).min_by_key(|(p,_)| *p);
                let Some((end, separator)) = end else { break; };
                let frame = std::str::from_utf8(&bytes[..end]).map_err(|_| "Invalid MCP event encoding.")?;
                let data = frame.lines().filter_map(|line| line.strip_prefix("data:").map(|l| l.strip_prefix(' ').unwrap_or(l))).collect::<Vec<_>>().join("\n");
                if !data.is_empty() {
                    let v = serde_json::from_str(&data).map_err(|_| "Invalid MCP event data.")?;
                    if let Some(result) = rpc_value(v, id)? { return Ok(result); }
                }
                bytes.drain(..end+separator);
            }
        }
    }
    if sse { return Err("MCP stream ended without a response.".into()); }
    let value = serde_json::from_slice(&bytes).map_err(|_| "Invalid MCP JSON response.")?;
    rpc_value(value, id)?.ok_or("MCP response did not match the request.".into())
}

struct McpClient {
    client: Client, kind: String, url: Url, token: Option<String>,
    session: Option<String>, protocol: String, next_id: u64,
}
impl McpClient {
    fn new(kind: &str, url: Url, token: Option<String>) -> Result<Self, String> {
        if let Some(t) = &token { check_token(t)?; }
        if kind == "github" && token.is_none() { return Err("Connect GitHub using a personal access token.".into()); }
        let client = Client::builder().timeout(Duration::from_secs(15)).connect_timeout(Duration::from_secs(6))
            .redirect(reqwest::redirect::Policy::none()).no_proxy().build().map_err(|_| "Could not initialize MCP connection.")?;
        Ok(Self { client, kind: kind.into(), url, token, session: None, protocol: PROTOCOL.into(), next_id: 0 })
    }
    fn request(&self, method: reqwest::Method) -> reqwest::RequestBuilder {
        let mut r = self.client.request(method, self.url.clone()).header("Accept", "application/json, text/event-stream");
        if let Some(token) = &self.token { r = r.bearer_auth(token); }
        if let Some(session) = &self.session { r = r.header("Mcp-Session-Id", session.as_str()); }
        if self.next_id > 1 { r = r.header("MCP-Protocol-Version", self.protocol.as_str()); }
        if self.kind == "github" {
            r = r.header("X-MCP-Readonly", "true").header("X-MCP-Toolsets", "repos,issues,pull_requests,context");
        }
        r
    }
    async fn post(&self, value: &Value) -> Result<Response, String> {
        let r = self.request(reqwest::Method::POST).json(value).send().await.map_err(|_| "MCP service unavailable or timed out.")?;
        match r.status().as_u16() {
            401 | 403 => Err("Connector credential expired, invalid, or lacks permission. Reconnect in Settings.".into()),
            404 => Err("MCP endpoint or session unavailable. Test the connection again.".into()),
            429 => Err("Connector rate limit reached. Try again later.".into()),
            _ if !r.status().is_success() => Err(format!("MCP service returned HTTP {}.", r.status().as_u16())),
            _ => Ok(r),
        }
    }
    async fn rpc(&mut self, method: &str, params: Value) -> Result<Value, String> {
        self.next_id += 1;
        let id = self.next_id;
        let r = self.post(&json!({"jsonrpc":"2.0","id":id,"method":method,"params":params})).await?;
        if method == "initialize" {
            if let Some(session) = r.headers().get("Mcp-Session-Id") {
                let s = session.to_str().map_err(|_| "Invalid MCP session identifier.")?;
                if s.is_empty() || s.len() > 256 || !s.bytes().all(|b| (0x21..=0x7e).contains(&b)) { return Err("Invalid MCP session identifier.".into()); }
                self.session = Some(s.into());
            }
        }
        rpc_response(r, id).await
    }
    async fn initialize(&mut self) -> Result<(), String> {
        let result = self.rpc("initialize", json!({"protocolVersion":PROTOCOL,"capabilities":{},"clientInfo":{"name":"Prometheus","version":"1"}})).await?;
        let p = result["protocolVersion"].as_str().unwrap_or("");
        if !matches!(p, "2025-03-26" | "2025-06-18" | "2025-11-25") { return Err("Unsupported MCP protocol version.".into()); }
        if !result["capabilities"]["tools"].is_object() { return Err("MCP server does not advertise tools.".into()); }
        self.protocol = p.into();
        // Set the negotiated header also on the notification (request sequence is still 1).
        let notification = self.request(reqwest::Method::POST).header("MCP-Protocol-Version", self.protocol.as_str())
            .json(&json!({"jsonrpc":"2.0","method":"notifications/initialized"})).send().await.map_err(|_| "MCP initialization failed.")?;
        if !notification.status().is_success() { return Err("MCP server rejected initialization.".into()); }
        Ok(())
    }
    async fn tools(&mut self) -> Result<Vec<ToolInfo>, String> {
        let mut tools = Vec::new();
        let mut cursor: Option<String> = None;
        for _ in 0..4 {
            let result = self.rpc("tools/list", cursor.as_ref().map(|s| json!({"cursor":s})).unwrap_or(json!({}))).await?;
            for tool in catalog(&self.kind, &result)? {
                if self.token.as_ref().is_some_and(|t| tool.description.contains(t) || tool.schema.to_string().contains(t) || tool.name.contains(t)) { continue; }
                if !tools.iter().any(|t: &ToolInfo| t.name == tool.name) { tools.push(tool); }
                if tools.len() >= MAX_TOOLS { return Ok(tools); }
            }
            cursor = result["nextCursor"].as_str().filter(|s| !s.is_empty() && s.len() <= 512).map(str::to_string);
            if cursor.is_none() { break; }
        }
        Ok(tools)
    }
    async fn close(&self) {
        if self.session.is_some() {
            let _ = self.request(reqwest::Method::DELETE).timeout(Duration::from_secs(2)).send().await;
        }
    }
}

async fn discover(kind: &str, url: Url, token: Option<String>) -> Result<Vec<ToolInfo>, String> {
    let mut client = McpClient::new(kind, url, token)?;
    client.initialize().await?;
    let result = client.tools().await;
    client.close().await;
    result
}
#[tauri::command]
pub async fn connector_test(kind: String, address: String, token: Option<String>, local_only: bool) -> Result<Vec<ToolInfo>, String> {
    let url = endpoint(&kind, &address, local_only)?;
    let supplied = token.filter(|t| !t.is_empty());
    let saved = match supplied.as_ref() { Some(t) => Some(t.clone()), None => read_token(&kind, &url)? };
    // Persist only after the actual connection and discovery succeeds.
    let tools = tokio::time::timeout(Duration::from_secs(25), discover(&kind, url.clone(), saved)).await
        .map_err(|_| "MCP connection timed out.")??;
    if let Some(t) = supplied { credential(&kind, &url)?.set_password(&t).map_err(|_| "Could not save connector credential.")?; }
    Ok(tools)
}
#[tauri::command]
pub fn connector_disconnect(kind: String, address: String) -> Result<(), String> {
    let url = endpoint(&kind, &address, false)?;
    match credential(&kind, &url)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err("Could not remove connector credential.".into()),
    }
}

async fn invoke_tool(kind: &str, url: Url, token: Option<String>, name: &str, args: Value, expected_schema: Value) -> Result<String, String> {
    if !safe_name(name) || (kind == "github" && !GITHUB_READ_TOOLS.contains(&name)) { return Err("Tool is not permitted.".into()); }
    let mut client = McpClient::new(kind, url, token)?;
    client.initialize().await?;
    let result = async {
        let tools = client.tools().await?;
        let tool = tools.iter().find(|t| t.name == name).ok_or("Tool no longer available. Test the connector again.")?;
        if tool.schema != expected_schema { return Err("Tool schema changed. Test the connector again.".into()); }
        validate_arguments(&tool.schema, &args)?;
        let output = client.rpc("tools/call", json!({"name":name,"arguments":args})).await?;
        if output["isError"] == true { return Err("The connector tool reported an error. Check permissions and input.".into()); }
        // MCP resources, binary data and links aren't resolved or executed by the app.
        let mut text = String::new();
        if let Some(items) = output["content"].as_array() {
            for item in items.iter().take(20) {
                if item["type"] == "text" {
                    if let Some(data) = item["text"].as_str() {
                        text.push_str(data);
                        text.push('\n');
                        if text.len() >= 7500 { break; }
                    }
                }
            }
        }
        if text.is_empty() {
            if let Some(structured) = output.get("structuredContent") { text = structured.to_string(); }
        }
        if text.is_empty() { text = "Connector returned no text data.".into(); }
        if let Some(token) = &client.token { text = text.replace(token, "[credential removed]"); }
        let mut end = text.len().min(7500);
        while !text.is_char_boundary(end) { end -= 1; }
        text.truncate(end);
        Ok(text)
    }.await;
    client.close().await;
    result
}
#[tauri::command]
pub async fn connector_call(request_id: String, kind: String, address: String, name: String,
    arguments: Value, schema: Value, local_only: bool, registry: State<'_, StreamRegistry>) -> Result<String, String> {
    let url = endpoint(&kind, &address, local_only)?;
    let token = read_token(&kind, &url)?;
    let flag = Arc::new(AtomicBool::new(false));
    registry.register(&request_id, flag.clone());
    let result = if flag.load(Ordering::Relaxed) { Err("Connector cancelled.".into()) } else {
        match select(Box::pin(invoke_tool(&kind, url, token, &name, arguments, schema)), Box::pin(cancelled(&flag))).await {
            Either::Left((r, _)) => r,
            Either::Right(_) => Err("Connector cancelled. The server may already have received the call.".into()),
        }
    };
    registry.remove(&request_id);
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn restrict_endpoints_and_github_tools() {
        assert!(endpoint("github", GITHUB, false).is_ok());
        assert!(endpoint("github","https://evil.example/mcp",false).is_err());
        assert!(endpoint("mcp","http://evil.example/mcp",false).is_err());
        assert!(endpoint("mcp","https://token@evil.example/mcp",false).is_err());
        assert!(endpoint("mcp","http://127.0.0.1:8000/mcp",true).is_err());
        let schema = json!({"type":"object","properties":{}});
        let data = json!({"tools":[{"name":"get_me","inputSchema":schema},{"name":"create_issue","inputSchema":schema}]});
        let result = catalog("github",&data).unwrap();
        assert_eq!(result.len(),1);
        assert_eq!(result[0].name,"get_me");
        assert_eq!(catalog("mcp",&data).unwrap().len(),2);
    }
    #[test]
    fn rejects_unknown_wrong_type_and_mismatched_response() {
        let schema = json!({"type":"object","properties":{"q":{"type":"string"}},"required":["q"]});
        assert!(validate_arguments(&schema,&json!({"q":"hello"})).is_ok());
        assert!(validate_arguments(&schema,&json!({"q":1})).is_err());
        assert!(validate_arguments(&schema,&json!({"q":"hello","other":1})).is_err());
        assert!(validate_arguments(&schema,&json!({})).is_err());
        assert!(rpc_value(json!({"jsonrpc":"2.0","id":9,"result":{}}),1).unwrap().is_none());
    }
    #[tokio::test]
    async fn streamable_http_lifecycle_with_session_and_sse() {
        use tokio::{net::TcpListener, io::{AsyncReadExt,AsyncWriteExt}};
        let listener=TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address=listener.local_addr().unwrap();
        let schema=json!({"type":"object","properties":{"q":{"type":"string"}},"required":["q"]});
        let schema_server=schema.clone();
        let server=tokio::spawn(async move {
            for i in 0..5 {
                let (mut socket,_)=listener.accept().await.unwrap();
                let mut bytes=Vec::new();
                let mut buf=[0;4096];
                loop {
                    let n=socket.read(&mut buf).await.unwrap();
                    assert!(n>0);
                    bytes.extend_from_slice(&buf[..n]);
                    if let Some(end)=bytes.windows(4).position(|w| w==b"\r\n\r\n") {
                        let head=String::from_utf8_lossy(&bytes[..end]).to_lowercase();
                        let count=head.lines().find_map(|l| l.strip_prefix("content-length:").and_then(|v|v.trim().parse::<usize>().ok())).unwrap_or(0);
                        if bytes.len()>=end+4+count { break; }
                    }
                }
                let req=String::from_utf8_lossy(&bytes);
                assert!(req.to_lowercase().contains("authorization: bearer test-secret"));
                if i>0 { assert!(req.to_lowercase().contains("mcp-session-id: test-session")); }
                let (status,headers,body)=match i {
                    0=>{assert!(req.contains("\"method\":\"initialize\""));
                        ("200 OK","Mcp-Session-Id: test-session\r\nContent-Type: application/json\r\n",json!({"jsonrpc":"2.0","id":1,"result":{"protocolVersion":PROTOCOL,"capabilities":{"tools":{}}}}).to_string())},
                    1=>{assert!(req.contains("notifications/initialized")); ("202 Accepted","","".into())},
                    2=>{assert!(req.contains("tools/list")); ("200 OK","Content-Type: text/event-stream\r\n",format!("data: {}\r\n\r\n",json!({"jsonrpc":"2.0","id":2,"result":{"tools":[{"name":"test","inputSchema":schema_server}]}})))},
                    3=>{assert!(req.contains("tools/call")); assert!(req.contains("\"q\":\"hello\""));
                        ("200 OK","Content-Type: application/json\r\n",json!({"jsonrpc":"2.0","id":3,"result":{"content":[{"type":"text","text":"answer test-secret"}]}}).to_string())},
                    _=>{assert!(req.starts_with("DELETE ")); ("200 OK","","".into())},
                };
                let response=format!("HTTP/1.1 {status}\r\n{headers}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",body.len());
                socket.write_all(response.as_bytes()).await.unwrap();
            }
        });
        let result=invoke_tool("mcp",Url::parse(&format!("http://{address}/mcp")).unwrap(),Some("test-secret".into()),"test",json!({"q":"hello"}),schema).await.unwrap();
        assert_eq!(result,"answer [credential removed]\n");
        server.await.unwrap();
    }
}

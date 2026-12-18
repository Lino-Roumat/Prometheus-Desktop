# Tool framework

Prometheus exposes typed, permission-checked tools to Ollama and OpenAI-compatible providers. Tool-capable Ollama models receive native function schemas. OpenAI-compatible providers receive the same schemas when supported; if a provider explicitly rejects tool support, the app uses the bounded whole-response text protocol instead. Native tool arguments are collected separately from reasoning and prose. Each round accepts a single complete call, validates its name and arguments, and requires approval before an external action. A malformed request receives one corrective generation, never a speculative execution. Explicit natural-language web search requests and /search bypass model-generated calls.

Every definition declares a risk category, argument validator, approval description and cancellable executor. The session enforces a configurable 1–3 call budget, execution timeout, cancellation, duplicate prevention, bounded results and observable status transitions. Each call needs its own approval; denial ends tool execution for that turn. Native calls and results are transient, not separate persisted chat messages. App-generated source links are numbered continuously across search rounds. The model cannot invoke tools beyond the approved registry.

## Web search setup

In Settings > Tools & Connectors, enable Web search and pick a search service:

- **Tavily** (default, recommended): a hosted search API. Create a free account at https://app.tavily.com (1,000 searches a month, no credit card), paste the `tvly-` key and press Save. Prometheus checks the key with one small search, then keeps it in the OS credential store under `provider:websearch:tavily`; the webview can save, check or remove it but never read it back. Only `https://api.tavily.com/search` is contacted, with `search_depth: basic` (1 credit per search).
- **SearXNG (advanced)**: provide a trusted SearXNG server URL (HTTPS, or HTTP on localhost). The instance must have JSON output enabled; many public instances do not. No account or key is needed. See https://docs.searxng.org/dev/search_api.html. People who had a SearXNG URL saved before v0.6.17 stay on SearXNG.

Use /search your query, or ask a model to look something up. Prometheus shows the exact query and destination before making the request. The query goes to the selected search service (and, for SearXNG, its upstream engines); bounded result snippets go to the selected inference model. No full conversation, attached files, or memory are sent to the search endpoint by the tool. A model could propose a query containing private information, so inspect it before approval. Cancellation aborts the native HTTP future; the search service may already have received the query. No web pages are downloaded or executed.

Response payloads are capped at 1 MiB, redirects rejected, results deduplicated and limited to 3–8 by the user. Timeout is configurable (10–30 seconds). Search only returns snippets; sources are not independently fact-checked.

## Future integrations

Code execution, file/folder access, memory and knowledge tools, connectors and MCP transports should be registered individually after implementing their own native sandbox, path/scope validation and permissions. Do not treat this registry as a sandbox or enable arbitrary MCP servers without reviewing their capabilities. Existing attachments, memory, knowledge and creations remain unchanged. No multi-agent orchestration is included.

# Tool framework (first increment)

Prometheus exposes a small registry of typed tool definitions to the same conversation flow used by Ollama and OpenAI-compatible providers. Tool execution is always app-side. A model may request one registered, enabled tool using a strictly parsed whole-response <tool_call> JSON envelope; this avoids depending on provider-specific function-call formats. Models that do not reliably produce the envelope can use the user command /search query. This is a portable protocol, not native function-call support.

Every definition declares a risk category, argument validator, approval description and cancellable executor. External, sensitive and destructive operations require an affirmative approval callback. The session enforces a call budget, execution timeout, cancellation, bounded results and observable status transitions. Search has a one-call per answer limit; search results cannot trigger further actions. Model-generated tool requests and results are not persisted as separate chat messages. The final answer contains app-generated source links from actual search results.

## Web search setup

In Settings > Tools & Connectors, enable Web search and pick a search service:

- **Tavily** (default, recommended): a hosted search API. Create a free account at https://app.tavily.com (1,000 searches a month, no credit card), paste the `tvly-` key and press Save. Prometheus checks the key with one small search, then keeps it in the OS credential store under `provider:websearch:tavily`; the webview can save, check or remove it but never read it back. Only `https://api.tavily.com/search` is contacted, with `search_depth: basic` (1 credit per search).
- **SearXNG (advanced)**: provide a trusted SearXNG server URL (HTTPS, or HTTP on localhost). The instance must have JSON output enabled; many public instances do not. No account or key is needed. See https://docs.searxng.org/dev/search_api.html. People who had a SearXNG URL saved before v0.6.17 stay on SearXNG.

Use /search your query, or ask a model to look something up. Prometheus shows the exact query and destination before making the request. The query goes to the selected search service (and, for SearXNG, its upstream engines); bounded result snippets go to the selected inference model. No full conversation, attached files, or memory are sent to the search endpoint by the tool. A model could propose a query containing private information, so inspect it before approval. Cancellation aborts the native HTTP future; the search service may already have received the query. No web pages are downloaded or executed.

Response payloads are capped at 1 MiB, redirects rejected, results deduplicated and limited to 3–8 by the user. Timeout is configurable (10–30 seconds). Search only returns snippets; sources are not independently fact-checked.

## Future integrations

Code execution, file/folder access, memory and knowledge tools, connectors and MCP transports should be registered individually after implementing their own native sandbox, path/scope validation and permissions. Do not treat this registry as a sandbox or enable arbitrary MCP servers without reviewing their capabilities. Existing attachments, memory, knowledge and creations remain unchanged. No multi-agent orchestration is included.

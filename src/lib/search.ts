import { db } from "./db";
import { ollamaEmbed } from "./ollama";
import { createSearchService } from "./searchCore";
export type { SearchKind, SearchOptions, SearchResult, SearchResponse } from "./searchCore";

/** Default searches never call an inference provider. Comet may explicitly opt into local semantic search. */
export const searchWorkspace = createSearchService(db, ollamaEmbed);

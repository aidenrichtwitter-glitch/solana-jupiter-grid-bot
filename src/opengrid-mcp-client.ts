/**
 * Minimal Streamable HTTP client for the hosted OpenGrid MCP server.
 * Zero dependencies: uses the global fetch available in Node 18+.
 *
 * - Default endpoint https://mcp.opengrid.us/mcp (override with OPENGRID_MCP_URL)
 * - Sends Accept: application/json, text/event-stream and parses JSON or SSE bodies
 * - Echoes Mcp-Session-Id when the server returns one
 * - Reads the API key only from OPENGRID_API_KEY and sends it as a bare X-API-Key header
 */

declare const process: { env: Record<string, string | undefined>; argv: string[]; exitCode?: number; stdout: { write(s: string): void } };

export const DEFAULT_MCP_URL = "https://mcp.opengrid.us/mcp";
export const DEFAULT_API_BASE = "https://opengrid.us";
export const PROTOCOL_VERSION = "2025-03-26";
export const USER_AGENT = "OpenGridAgent/1.0 (solana-jupiter-grid-bot)";

export interface JsonRpcResponse {
  jsonrpc: string;
  id?: number | string | null;
  result?: any;
  error?: { code: number; message: string; data?: unknown };
}

export function parseMcpBody(body: string, contentType = ""): JsonRpcResponse[] {
  const text = body.trim();
  if (!text) return [];
  if (contentType.includes("text/event-stream") || text.startsWith("event:") || text.startsWith("data:")) {
    const out: JsonRpcResponse[] = [];
    for (const line of text.split(/\r?\n/)) {
      if (line.startsWith("data:")) {
        const data = line.slice(5).trim();
        if (data && data !== "[DONE]") out.push(JSON.parse(data));
      }
    }
    return out;
  }
  const parsed = JSON.parse(text);
  return Array.isArray(parsed) ? parsed : [parsed];
}

export class OpenGridMcpClient {
  url: string;
  apiKey: string;
  sessionId: string | null = null;
  private nextId = 1;

  constructor(options: { url?: string; apiKey?: string } = {}) {
    this.url = options.url || process.env.OPENGRID_MCP_URL || DEFAULT_MCP_URL;
    this.apiKey = options.apiKey ?? process.env.OPENGRID_API_KEY ?? "";
  }

  async request(method: string, params: Record<string, unknown> = {}): Promise<JsonRpcResponse> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "User-Agent": USER_AGENT,
    };
    if (this.apiKey) headers["X-API-Key"] = this.apiKey;
    if (this.sessionId) headers["mcp-session-id"] = this.sessionId;
    const res = await fetch(this.url, {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", id: this.nextId++, method, params }),
    });
    const sid = res.headers.get("mcp-session-id");
    if (sid) this.sessionId = sid;
    const text = await res.text();
    let frames: JsonRpcResponse[] = [];
    try {
      frames = parseMcpBody(text, res.headers.get("content-type") || "");
    } catch {
      frames = [];
    }
    if (!frames.length) throw new Error(`OpenGrid MCP HTTP ${res.status} for ${method}: ${text.slice(0, 300)}`);
    return frames[0];
  }

  initialize(name = "solana-jupiter-grid-bot") {
    return this.request("initialize", { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name, version: "0.1.0" } });
  }

  listTools() {
    return this.request("tools/list", {});
  }

  callTool(name: string, args: Record<string, unknown> = {}) {
    return this.request("tools/call", { name, arguments: args });
  }
}

export interface ToolOutcome {
  isError: boolean;
  text: string;
  json: any;
}

/** Unwrap an MCP tools/call response into text plus parsed JSON when the text is JSON. */
export function toolOutcome(resp: JsonRpcResponse): ToolOutcome {
  if (resp.error) return { isError: true, text: resp.error.message, json: null };
  const r = resp.result || {};
  const text = Array.isArray(r.content) ? r.content.map((c: any) => (typeof c.text === "string" ? c.text : JSON.stringify(c))).join("\n") : JSON.stringify(r);
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { isError: Boolean(r.isError), text, json };
}

export function hasApiKey(): boolean {
  return Boolean(process.env.OPENGRID_API_KEY && process.env.OPENGRID_API_KEY.trim());
}

/** Call the OpenGrid Agent REST API. Paper endpoints only are used by this repo. */
export async function restCall(method: "GET" | "POST", path: string, body?: unknown, apiKey = process.env.OPENGRID_API_KEY || ""): Promise<{ status: number; json: any; text: string }> {
  const base = (process.env.OPENGRID_API_BASE || DEFAULT_API_BASE).replace(/\/$/, "");
  const headers: Record<string, string> = { Accept: "application/json", "User-Agent": USER_AGENT };
  if (apiKey) headers["X-API-Key"] = apiKey;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}

export const KEY_HELP = [
  "No OPENGRID_API_KEY set. Keyless discovery above works without one.",
  "Paper grid tools need an OpenGrid Agent API key (scope write:paper):",
  "  - run the signup example (npm run signup) to self-issue a key, or",
  "  - sign in at https://opengrid.us and create one in Settings -> Agent API keys.",
  "Then: export OPENGRID_API_KEY=ogk_live_...   (never commit it)",
].join("\n");

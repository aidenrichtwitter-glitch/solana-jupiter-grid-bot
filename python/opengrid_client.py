"""Minimal standard-library client for the hosted OpenGrid MCP server and paper REST API.

- Default endpoint https://mcp.opengrid.us/mcp (override with OPENGRID_MCP_URL)
- Sends Accept: application/json, text/event-stream and parses JSON or SSE bodies
- Echoes Mcp-Session-Id when the server returns one
- Sends User-Agent: OpenGridAgent/1.0
- Reads the API key only from OPENGRID_API_KEY and sends it as a bare X-API-Key header
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

DEFAULT_MCP_URL = "https://mcp.opengrid.us/mcp"
DEFAULT_API_BASE = "https://opengrid.us"
PROTOCOL_VERSION = "2025-03-26"
USER_AGENT = "OpenGridAgent/1.0 (solana-jupiter-grid-bot)"


def parse_mcp_body(raw: str, content_type: str = "") -> List[Dict[str, Any]]:
    text = raw.strip()
    if not text:
        return []
    if "text/event-stream" in content_type or text.startswith(("event:", "data:")):
        out = []
        for line in text.splitlines():
            if line.startswith("data:"):
                payload = line[5:].strip()
                if payload and payload != "[DONE]":
                    out.append(json.loads(payload))
        return out
    parsed = json.loads(text)
    return parsed if isinstance(parsed, list) else [parsed]


class OpenGridMcpClient:
    def __init__(self, url: Optional[str] = None, api_key: Optional[str] = None, timeout: float = 30.0) -> None:
        self.url = url or os.environ.get("OPENGRID_MCP_URL") or DEFAULT_MCP_URL
        self.api_key = api_key if api_key is not None else os.environ.get("OPENGRID_API_KEY", "")
        self.timeout = timeout
        self.session_id: Optional[str] = None
        self._next_id = 1

    def request(self, method: str, params: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "User-Agent": USER_AGENT,
        }
        if self.api_key:
            headers["X-API-Key"] = self.api_key
        if self.session_id:
            headers["mcp-session-id"] = self.session_id
        payload = {"jsonrpc": "2.0", "id": self._next_id, "method": method, "params": params or {}}
        self._next_id += 1
        req = urllib.request.Request(self.url, data=json.dumps(payload).encode(), headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
                sid = resp.headers.get("mcp-session-id")
                ctype = resp.headers.get("content-type", "")
        except urllib.error.HTTPError as exc:
            raw = exc.read().decode("utf-8", errors="replace")
            sid = exc.headers.get("mcp-session-id") if exc.headers else None
            ctype = exc.headers.get("content-type", "") if exc.headers else ""
        if sid:
            self.session_id = sid
        frames = parse_mcp_body(raw, ctype)
        if not frames:
            raise RuntimeError(f"Empty MCP response for {method}: {raw[:300]}")
        return frames[0]

    def initialize(self, name: str = "solana-jupiter-grid-bot") -> Dict[str, Any]:
        return self.request("initialize", {"protocolVersion": PROTOCOL_VERSION, "capabilities": {}, "clientInfo": {"name": name, "version": "0.1.0"}})

    def list_tools(self) -> Dict[str, Any]:
        return self.request("tools/list", {})

    def call_tool(self, name: str, args: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        return self.request("tools/call", {"name": name, "arguments": args or {}})


def tool_outcome(resp: Dict[str, Any]) -> Tuple[bool, str, Any]:
    """Return (is_error, text, parsed_json_or_None) for a tools/call response."""
    if "error" in resp:
        return True, str(resp["error"].get("message", resp["error"])), None
    result = resp.get("result") or {}
    content = result.get("content")
    if isinstance(content, list):
        text = "\n".join(c.get("text", json.dumps(c)) if isinstance(c, dict) else str(c) for c in content)
    else:
        text = json.dumps(result)
    try:
        parsed = json.loads(text)
    except ValueError:
        parsed = None
    return bool(result.get("isError")), text, parsed


def rest_call(method: str, path: str, body: Optional[Dict[str, Any]] = None, api_key: Optional[str] = None) -> Tuple[int, Any, str]:
    base = (os.environ.get("OPENGRID_API_BASE") or DEFAULT_API_BASE).rstrip("/")
    key = api_key if api_key is not None else os.environ.get("OPENGRID_API_KEY", "")
    headers = {"Accept": "application/json", "User-Agent": USER_AGENT}
    if key:
        headers["X-API-Key"] = key
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode()
    req = urllib.request.Request(base + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            status, raw = resp.status, resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        status, raw = exc.code, exc.read().decode("utf-8", errors="replace")
    try:
        parsed = json.loads(raw)
    except ValueError:
        parsed = None
    return status, parsed, raw


KEY_HELP = "\n".join([
    "No OPENGRID_API_KEY set. Keyless discovery above works without one.",
    "Paper grid tools need an OpenGrid Agent API key (scope write:paper):",
    "  - run the signup example (npm run signup) to self-issue a key, or",
    "  - sign in at https://opengrid.us and create one in Settings -> Agent API keys.",
    "Then: export OPENGRID_API_KEY=ogk_live_...   (never commit it)",
])

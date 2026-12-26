#!/usr/bin/env python3
"""Keyless discovery (Python). No API key, no wallet, no private key."""

import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from opengrid_client import OpenGridMcpClient, tool_outcome  # noqa: E402


def main() -> int:
    c = OpenGridMcpClient()
    print(f"Endpoint: {c.url} (key: {'set' if c.api_key else 'none'})")
    init = c.initialize()
    print("initialize ->", (init.get("result") or {}).get("serverInfo"))
    tools = (c.list_tools().get("result") or {}).get("tools") or []
    print(f"tools/list -> {len(tools)} tools (live count)")
    err, text, js = tool_outcome(c.call_tool("opengrid_start_here"))
    headline = ((js or {}).get("startHere") or {}).get("headline") if isinstance(js, dict) else None
    print(f"opengrid_start_here -> {'ERROR' if err else 'ok'}: {headline or text[:120]}")
    err, text, _ = tool_outcome(c.call_tool("agent_search", {"q": "jupiter grid trading bot"}))
    print(f"agent_search \"jupiter grid trading bot\" -> {'ERROR' if err else 'ok'}, top matches:")
    for h in re.findall(r"^## .+$", text, flags=re.M)[:5]:
        print("  " + h)
    err, text, _ = tool_outcome(c.call_tool("list_paper_grids"))
    if not c.api_key:
        print(f"list_paper_grids without key -> {'key required (expected): ' + text[:80] if err else 'unexpected success'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

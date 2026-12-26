#!/usr/bin/env python3
"""Paper grid: create -> status -> fills -> replay -> close (Python). Simulated funds only.

Paper grids are created through the OpenGrid Agent REST API (POST /api/agent/paper/grids).
Status and replay use the MCP tools list_paper_grids and paper_grid_replay.
Needs OPENGRID_API_KEY; without it the script prints how to get one and exits 0.
Pass --keep to leave the paper grid open.
"""

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from opengrid_client import KEY_HELP, OpenGridMcpClient, rest_call, tool_outcome  # noqa: E402
from grid_calculator import compute_grid  # noqa: E402


def pick(obj, *keys):
    if not isinstance(obj, dict):
        return None
    for k in keys:
        if obj.get(k) is not None:
            return obj[k]
    return None


def grid_id(js):
    if not isinstance(js, dict):
        return None
    g = js.get("grid") or (js.get("data") or {}).get("grid") if isinstance(js.get("data"), dict) else js.get("grid")
    g = g or js.get("data") or js
    gid = pick(g, "id", "gridId", "_id")
    return None if gid is None else str(gid)


def main() -> int:
    keep = "--keep" in sys.argv
    plan = compute_grid(lower=120, upper=180, levels=11, price=150, investment=1000, spacing="geometric")
    print(f"Calculator plan: {plan['inputs']['levels']} rungs, geometric step {plan['geometric']['min_step_pct']:.4f}%, break-even step {plan['break_even_step_pct']:.4f}%")

    mcp = OpenGridMcpClient()
    mcp.initialize()
    err, _, _ = tool_outcome(mcp.call_tool("opengrid_start_here"))
    print(f"Keyless check: opengrid_start_here -> {'ERROR' if err else 'ok'}")

    if not os.environ.get("OPENGRID_API_KEY"):
        print("\n" + KEY_HELP)
        return 0

    body = {"symbol": "SOL", "investmentUsd": 1000, "levels": 11, "rangePercent": 40, "spacing": "geometric", "name": "solana-jupiter-grid-bot paper demo"}
    status, js, raw = rest_call("POST", "/api/agent/paper/grids", body)
    print(f"POST /api/agent/paper/grids -> HTTP {status}")
    if status >= 300:
        print(raw[:600])
        return 1
    gid = grid_id(js)
    print("paper grid id:", gid or "(not found in response)")
    if not gid:
        print(raw[:800])

    err, text, js = tool_outcome(mcp.call_tool("list_paper_grids"))
    grids = []
    if isinstance(js, dict):
        grids = js.get("grids") or (js.get("data") or {}).get("grids") or []
    elif isinstance(js, list):
        grids = js
    print("MCP list_paper_grids -> " + (f"ERROR: {text[:200]}" if err else f"{len(grids)} open paper grid(s)"))
    mine = next((g for g in grids if isinstance(g, dict) and str(pick(g, "id", "gridId", "_id")) == gid), None)
    if mine:
        print("  this grid:", json.dumps({k: pick(mine, k) for k in ("status", "levels", "spacing", "lowerPrice", "upperPrice", "markPriceUsd", "buyLevels", "sellLevels")}))

    if gid:
        st, fj, _ = rest_call("GET", f"/api/agent/paper/grids/{gid}/fills")
        rows = (fj or {}).get("fills") if isinstance(fj, dict) else None
        if rows is None and isinstance(fj, dict) and isinstance(fj.get("data"), dict):
            rows = fj["data"].get("fills")
        print(f"GET fills -> HTTP {st}, {len(rows) if isinstance(rows, list) else '?'} fill row(s)")

    err, text, js = tool_outcome(mcp.call_tool("paper_grid_replay", {
        "prices": [150, 141, 132, 145, 158, 166, 151, 139, 150],
        "centerPrice": 150, "levels": 11, "investmentUsd": 1000, "rangePercent": 40,
    }))
    if err:
        print("MCP paper_grid_replay -> ERROR:", text[:300])
    else:
        j = js if isinstance(js, dict) else {}
        fills = j.get("fills") if isinstance(j.get("fills"), list) else []
        fin = j.get("final") or {}
        print("MCP paper_grid_replay -> ok (simulated, nothing saved):", json.dumps({
            "persisted": j.get("persisted"), "centerPriceUsd": j.get("centerPriceUsd"),
            "lowerPrice": j.get("lowerPrice"), "upperPrice": j.get("upperPrice"),
            "fillCount": len(fills), "gridProfitUsd": fin.get("gridProfitUsd"), "feesUsd": fin.get("feesUsd"),
        }))

    if gid and not keep:
        st, _, _ = rest_call("POST", f"/api/agent/paper/grids/{gid}/close", {})
        print(f"POST close -> HTTP {st}")
    elif gid:
        print("--keep set: paper grid left open:", gid)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

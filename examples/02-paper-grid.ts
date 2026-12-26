/**
 * 02 - Paper grid: create -> status -> fills -> replay -> close. Simulated funds only.
 *
 * Paper grids are created through the OpenGrid Agent REST API (POST /api/agent/paper/grids),
 * which is the documented way to open a paper grid. Status and replay use the MCP tools
 * list_paper_grids and paper_grid_replay. Nothing here touches a live grid or a wallet.
 *
 * Needs OPENGRID_API_KEY. Without it, the script prints how to get one and exits 0.
 * Pass --keep to leave the paper grid open instead of closing it at the end.
 */
import { OpenGridMcpClient, toolOutcome, restCall, hasApiKey, KEY_HELP } from "../src/opengrid-mcp-client.js";
import { computeGrid } from "../src/grid-calculator.js";

declare const process: { argv: string[]; exitCode?: number };

function pick(obj: any, keys: string[]): any {
  for (const k of keys) if (obj && obj[k] !== undefined && obj[k] !== null) return obj[k];
  return undefined;
}

function gridId(json: any): string | undefined {
  const g = json?.grid ?? json?.data?.grid ?? json?.data ?? json;
  const id = pick(g, ["id", "gridId", "_id"]);
  return id === undefined ? undefined : String(id);
}

async function main() {
  const keep = process.argv.includes("--keep");

  // Offline planning first: size the grid with the calculator (no network).
  const plan = computeGrid({ lower: 120, upper: 180, levels: 11, price: 150, investment: 1000, spacing: "geometric" });
  console.log(`Calculator plan: ${plan.inputs.levels} rungs, geometric step ${plan.geometric.minStepPct.toFixed(4)}%, break-even step ${plan.breakEvenStepPct.toFixed(4)}%`);

  const mcp = new OpenGridMcpClient();
  await mcp.initialize();
  const start = toolOutcome(await mcp.callTool("opengrid_start_here"));
  console.log(`Keyless check: opengrid_start_here -> ${start.isError ? "ERROR" : "ok"}`);

  if (!hasApiKey()) {
    console.log("\n" + KEY_HELP);
    return;
  }

  // 1. Create a paper grid on SOL. rangePercent is the full band width as a percent of the center.
  const body = {
    symbol: "SOL",
    investmentUsd: 1000,
    levels: 11,
    rangePercent: 40,
    spacing: "geometric",
    name: "solana-jupiter-grid-bot paper demo",
  };
  const created = await restCall("POST", "/api/agent/paper/grids", body);
  console.log(`POST /api/agent/paper/grids -> HTTP ${created.status}`);
  if (created.status >= 300) {
    console.log(created.text.slice(0, 600));
    process.exitCode = 1;
    return;
  }
  const id = gridId(created.json);
  console.log("paper grid id:", id ?? "(not found in response)");
  if (!id) console.log(created.text.slice(0, 800));

  // 2. Status through MCP.
  const status = toolOutcome(await mcp.callTool("list_paper_grids"));
  const grids: any[] = status.json?.grids ?? status.json?.data?.grids ?? (Array.isArray(status.json) ? status.json : []);
  console.log(`MCP list_paper_grids -> ${status.isError ? "ERROR: " + status.text.slice(0, 200) : `${grids.length} open paper grid(s)`}`);
  const mine = grids.find((g) => String(pick(g, ["id", "gridId", "_id"])) === id);
  if (mine) {
    console.log("  this grid:", JSON.stringify({
      status: pick(mine, ["status"]),
      levels: pick(mine, ["levels", "gridLevels"]),
      spacing: pick(mine, ["spacing"]),
      lowerPrice: pick(mine, ["lowerPrice"]),
      upperPrice: pick(mine, ["upperPrice"]),
      markPriceUsd: pick(mine, ["markPriceUsd"]),
      buyLevels: pick(mine, ["buyLevels"]),
      sellLevels: pick(mine, ["sellLevels"]),
    }));
  }

  // 3. Fills for this grid (REST).
  if (id) {
    const fills = await restCall("GET", `/api/agent/paper/grids/${encodeURIComponent(id)}/fills`);
    const rows = fills.json?.fills ?? fills.json?.data?.fills ?? [];
    console.log(`GET fills -> HTTP ${fills.status}, ${Array.isArray(rows) ? rows.length : "?"} fill row(s)`);
  }

  // 4. Replay the same configuration on a custom price path through MCP (nothing is saved).
  const replay = toolOutcome(await mcp.callTool("paper_grid_replay", {
    prices: [150, 141, 132, 145, 158, 166, 151, 139, 150],
    centerPrice: 150,
    levels: 11,
    investmentUsd: 1000,
    rangePercent: 40,
  }));
  if (replay.isError) {
    console.log("MCP paper_grid_replay -> ERROR:", replay.text.slice(0, 300));
  } else {
    const j = replay.json ?? {};
    const fills: unknown[] = Array.isArray(j.fills) ? j.fills : [];
    const fin = j.final ?? {};
    console.log("MCP paper_grid_replay -> ok (simulated, nothing saved):", JSON.stringify({
      persisted: j.persisted,
      centerPriceUsd: j.centerPriceUsd,
      lowerPrice: j.lowerPrice,
      upperPrice: j.upperPrice,
      fillCount: fills.length,
      gridProfitUsd: fin.gridProfitUsd,
      feesUsd: fin.feesUsd,
    }));
  }

  // 5. Close the paper grid unless --keep.
  if (id && !keep) {
    const closed = await restCall("POST", `/api/agent/paper/grids/${encodeURIComponent(id)}/close`, {});
    console.log(`POST close -> HTTP ${closed.status}`);
  } else if (id) {
    console.log("--keep set: paper grid left open:", id);
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

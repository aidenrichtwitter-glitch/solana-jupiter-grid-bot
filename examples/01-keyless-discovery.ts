/**
 * 01 - Keyless discovery. No API key, no wallet, no private key.
 * initialize -> tools/list -> opengrid_start_here -> agent_search "jupiter grid".
 */
import { OpenGridMcpClient, toolOutcome } from "../src/opengrid-mcp-client.js";

declare const process: { exitCode?: number };

async function main() {
  const c = new OpenGridMcpClient();
  console.log(`Endpoint: ${c.url} (key: ${c.apiKey ? "set" : "none"})`);

  const init = await c.initialize();
  console.log("initialize ->", JSON.stringify(init.result?.serverInfo));

  const list = await c.listTools();
  const tools: any[] = list.result?.tools || [];
  console.log(`tools/list -> ${tools.length} tools (live count)`);

  const start = toolOutcome(await c.callTool("opengrid_start_here"));
  console.log(`opengrid_start_here -> ${start.isError ? "ERROR" : "ok"}: ${start.json?.startHere?.headline ?? start.text.slice(0, 120)}`);

  const search = toolOutcome(await c.callTool("agent_search", { q: "jupiter grid trading bot" }));
  const hits = (search.text.match(/^## .+$/gm) || []).slice(0, 5);
  console.log(`agent_search "jupiter grid trading bot" -> ${search.isError ? "ERROR" : "ok"}, top matches:`);
  for (const h of hits) console.log("  " + h);

  const paper = toolOutcome(await c.callTool("list_paper_grids"));
  console.log(`list_paper_grids without key -> ${paper.isError ? "key required (expected): " + paper.text.slice(0, 80) : "unexpected success"}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

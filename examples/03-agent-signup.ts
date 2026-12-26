/**
 * 03 - Agent self-signup (optional). Issues an OpenGrid Agent API key without a browser.
 *
 * agent_signup_challenge (keyless MCP) -> solve sha256(prefix + ":" + nonce) with
 * <difficulty> leading hex zeros -> POST https://opengrid.us/api/agent/signup.
 *
 * The key is printed ONCE to stdout. Store it in OPENGRID_API_KEY. Never commit it.
 * Not run in CI.
 */
import { createHash } from "node:crypto";
import { OpenGridMcpClient, toolOutcome, restCall } from "../src/opengrid-mcp-client.js";

declare const process: { exitCode?: number };

async function main() {
  const mcp = new OpenGridMcpClient();
  await mcp.initialize();
  const ch = toolOutcome(await mcp.callTool("agent_signup_challenge"));
  if (ch.isError || !ch.json?.challengeId) throw new Error("challenge failed: " + ch.text.slice(0, 300));
  const { challengeId, prefix, difficulty } = ch.json;
  const target = "0".repeat(Number(difficulty));
  let nonce = -1;
  for (let n = 0; n < 20_000_000; n++) {
    if (createHash("sha256").update(`${prefix}:${n}`).digest("hex").startsWith(target)) {
      nonce = n;
      break;
    }
  }
  if (nonce < 0) throw new Error("could not solve challenge");
  console.log(`challenge solved (difficulty ${difficulty}, nonce ${nonce})`);
  const res = await restCall("POST", "/api/agent/signup", { challengeId, nonce: String(nonce), name: "solana-jupiter-grid-bot" }, "");
  console.log(`POST /api/agent/signup -> HTTP ${res.status}`);
  const key = res.json?.apiKey ?? res.json?.key ?? res.json?.data?.apiKey;
  if (!key) {
    console.log(res.text.slice(0, 600));
    process.exitCode = 1;
    return;
  }
  console.log("Your Agent API key (shown once, keep it secret):");
  console.log(key);
  console.log("Store it with: export OPENGRID_API_KEY=<key>");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

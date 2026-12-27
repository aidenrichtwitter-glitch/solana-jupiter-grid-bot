# Solana Jupiter Grid Bot: Paper-by-Default Grid Trading Bot Starter & Calculator

[![Grid math tests + keyless MCP smoke](https://github.com/aidenrichtwitter-glitch/solana-jupiter-grid-bot/actions/workflows/smoke.yml/badge.svg)](https://github.com/aidenrichtwitter-glitch/solana-jupiter-grid-bot/actions/workflows/smoke.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D18-brightgreen)](package.json)
[![Python](https://img.shields.io/badge/python-%3E%3D3.9-blue)](python/)
[![npm opengrid-mcp](https://img.shields.io/npm/v/opengrid-mcp?label=npm%20opengrid-mcp&color=cb3837)](https://www.npmjs.com/package/opengrid-mcp)
[![PyPI opengrid-sdk](https://img.shields.io/pypi/v/opengrid-sdk?label=PyPI%20opengrid-sdk&color=3775a9)](https://pypi.org/project/opengrid-sdk/)

A **Solana grid trading bot** starter for grids routed through the **Jupiter** aggregator, built **paper-first**. It ships an offline **Jupiter grid spacing, break-even and fee calculator** in TypeScript and Python, plus runnable scripts that open, monitor, replay and close a **free Solana paper trading grid bot** through the hosted [OpenGrid](https://opengrid.us) MCP server and Agent API.

**No private key is needed.** The calculator runs fully offline, the MCP discovery calls are keyless, and paper grids use simulated funds. Optional live execution is non-custodial: signing happens in your own **AWS Policy Signer**.

- Solana grid bot: https://opengrid.us/solana-grid-bot
- Platform: https://opengrid.us
- Docs: https://docs.opengrid.us/
- Hosted MCP endpoint: `https://mcp.opengrid.us/mcp`

## Install via npm or PyPI

To talk to the hosted OpenGrid MCP server (`https://mcp.opengrid.us/mcp`, 52 MCP tools: 3 keyless, 49 require `X-API-Key`) from a client or script without cloning this repo:

- npm: [opengrid-mcp](https://www.npmjs.com/package/opengrid-mcp), run `npx -y opengrid-mcp` (stdio bridge for Claude Desktop and Windsurf, plus a JavaScript client). Check connectivity with `npx -y opengrid-mcp --check`.
- PyPI: [opengrid-sdk](https://pypi.org/project/opengrid-sdk/), install with `pip install opengrid-sdk` (zero-dependency Python client).

Setup details: [MCP quickstart](https://docs.opengrid.us/mcp-quickstart.html#packages).

## Contents

- [Why this repo](#why-this-repo)
- [Quickstart](#quickstart)
- [Grid spacing, break-even and fee calculator](#jupiter-grid-spacing-break-even--fee-calculator)
- [Paper grid quickstart (MCP + Agent API)](#paper-grid-quickstart-mcp--agent-api)
- [Connect Cursor, Claude Desktop or VS Code](#connect-cursor-claude-desktop-or-vs-code)
- [Architecture](#architecture)
- [Comparison](#comparison)
- [Optional non-custodial live execution](#optional-non-custodial-live-execution)
- [FAQ](#faq)
- [Related OpenGrid open-source tools](#related-opengrid-open-source-tools)

## Why this repo

- **Paper by default.** Test a SOL grid range, rung count and spacing on simulated funds before any live signing. OpenGrid's Solana paper trading grid bots are free.
- **Useful before connecting anything.** The calculator computes arithmetic and geometric rungs, order size per rung, the break-even step after swap fees, slippage and Solana base + priority fees, net per round trip and fee drag.
- **No keypair in `.env`.** Nothing in this repo asks for a wallet private key.
- **Agent-ready.** Keyless MCP discovery, Cursor / Claude Desktop / VS Code configs, and TypeScript + Python examples.
- **Tested.** CI runs the grid math unit tests in both languages and a live keyless smoke test against `https://mcp.opengrid.us/mcp`, with no secrets.

## Quickstart

```bash
git clone https://github.com/aidenrichtwitter-glitch/solana-jupiter-grid-bot.git
cd solana-jupiter-grid-bot

# 1. Offline calculator (Python, standard library only)
python3 python/grid_calculator.py --lower 120 --upper 180 --levels 11 --price 150 --investment 1000

# 2. Same calculator in TypeScript (needs Node 18+)
npm install
npm run build
npm run calc -- --spacing arithmetic

# 3. Keyless MCP discovery (no API key)
npm run discover
python3 python/keyless_discovery.py
bash scripts/quickstart.sh
```

## Jupiter Grid Spacing, Break-Even & Fee Calculator

The calculator is pure math with zero dependencies. Formulas follow the [grid and perps formula cheat sheet](https://docs.opengrid.us/tools/grid-and-perps-formula-cheat-sheet.html):

```text
Geometric ratio:  r = (upper / lower) ^ (1 / (levels - 1));   P_i = lower * r ^ i
Arithmetic step:  d = (upper - lower) / (levels - 1);         P_i = lower + i * d
Network cost/tx:  (base fee SOL + priority fee SOL) * SOL price
Break-even step (%) = 2 * swap fee (%) + 2 * slippage (%) + 2 * network cost per tx / value per interval * 100
Net per round trip  = value per interval * (step % - break-even step %) / 100
Fee drag (%)        = break-even step / step * 100
```

Default output (recorded from `python3 python/grid_calculator.py`):

```text
Jupiter Grid Spacing, Break-Even & Fee Calculator (offline math, not a backtest)
Range 120 - 180 | 11 rungs (10 intervals) | geometric spacing | start price 150 | capital 1000
Value per interval: 100.00
Network cost per tx: 0.015750 USD (base 5e-06 + priority 0.0001 SOL at 150 USD)
Costs: swap fee 0.1% per side, slippage 0.05% per side
Break-even step: 0.3315%
arithmetic step 3.4483% - 5.0000% | smallest step clears costs | net per round trip at smallest step 3.1168 | fee drag 9.61%
geometric  step 4.1380% - 4.1380% | smallest step clears costs | net per round trip at smallest step 3.8065 | fee drag 8.01%
Start inventory: 6 buy rungs, 5 sell rungs | base 3.017376 (~452.61) + quote 547.39

idx  price         step%     side  order(quote)  order(base)
0    120.000000    -         buy   100.00        0.833333
1    124.965569    4.1380    buy   100.00        0.800220
2    130.136613    4.1380    buy   100.00        0.768423
3    135.521632    4.1380    buy   100.00        0.737890
4    141.129483    4.1380    buy   100.00        0.708569
5    146.969385    4.1380    buy   100.00        0.680414
6    153.050940    4.1380    sell  100.00        0.653377
7    159.384149    4.1380    sell  100.00        0.627415
8    165.979424    4.1380    sell  100.00        0.602484
9    172.847610    4.1380    sell  100.00        0.578544
10   180.000000    4.1380    sell  100.00        0.555556
```

| Option | Meaning | Default |
| --- | --- | --- |
| `--lower`, `--upper` | Grid range | 120, 180 |
| `--levels` | Number of price rungs, 2..200 | 11 |
| `--price` | Current/start price, inside the range | 150 |
| `--investment` | Total capital in quote currency | 1000 |
| `--spacing` | `arithmetic` or `geometric` | `geometric` |
| `--swap-fee` | Swap fee per side, percent (example value; use your route's fee) | 0.10 |
| `--slippage` | Slippage / price impact per side, percent | 0.05 |
| `--base-fee-sol` | Solana base fee per transaction, SOL | 0.000005 |
| `--priority-fee-sol` | Solana priority fee per transaction, SOL | 0.0001 |
| `--sol-price` | SOL price in USD, to convert network fees | 150 |
| `--json` | JSON output | off |

Rungs below the start price are buy orders, rungs above it are sell orders. Capital is split equally across the intervals, and each rung shows its quote value and base quantity. The fee defaults are example inputs, not a quote from Jupiter; replace them with the fee and priority fee you actually see.

Use it as a library:

```ts
import { computeGrid } from "./dist/src/grid-calculator.js";
const result = computeGrid({ lower: 100, upper: 140, levels: 21, price: 118, investment: 500, priorityFeeSol: 0.0005 });
console.log(result.breakEvenStepPct, result.geometric.minStepPct);
```

```python
from python.grid_calculator import compute_grid
result = compute_grid(lower=100, upper=140, levels=21, price=118, investment=500, priority_fee_sol=0.0005)
print(result["break_even_step_pct"], result["geometric"]["min_step_pct"])
```

More background: [Solana grid bot fees, slippage and priority fee math](https://docs.opengrid.us/articles/106-solana-grid-bot-fees-slippage-priority-fee-math.html), [grid fee break-even calculator](https://docs.opengrid.us/tools/grid-fee-breakeven-calculator.html), [SOL/USDC grid setup and spacing](https://docs.opengrid.us/articles/129-sol-grid-trading-bot-sol-usdc-setup-spacing-jupiter.html).

## Paper grid quickstart (MCP + Agent API)

`tools/list` on the hosted MCP server works without a key. Three tools run without a key: `opengrid_start_here`, `agent_search` and `agent_signup_challenge`. Every other tool needs an `X-API-Key`.

1. **Keyless discovery:** `npm run discover` calls `initialize`, `tools/list`, `opengrid_start_here` and `agent_search`.
2. **Get an Agent API key (only for paper grids):** `npm run signup` solves the proof-of-work signup challenge and prints a key once, or create one at https://opengrid.us under Settings -> Agent API keys. Then `export OPENGRID_API_KEY=ogk_live_...`.
3. **Create, monitor, replay and close a paper grid:** `npm run paper-grid` or `python3 python/paper_grid.py`.

| Step | Call | Notes |
| --- | --- | --- |
| Plan | offline calculator | rung count, spacing, break-even step |
| Create | `POST https://opengrid.us/api/agent/paper/grids` | `symbol: "SOL"`, `investmentUsd`, `levels` 2..100, `rangePercent`, `spacing` |
| Status | MCP `list_paper_grids` | open paper grids, bounds, mark, buy/sell levels |
| Fills | `GET /api/agent/paper/grids/:id/fills` | one row per simulated fill |
| Replay | MCP `paper_grid_replay` | custom price path or `from`/`to` window; nothing is saved |
| Close | `POST /api/agent/paper/grids/:id/close` | flattens the paper grid (skip with `--keep`) |

Paper grids are opened through the Agent REST API because that is the documented endpoint for creating a paper grid; status and replay go through MCP. Both use the same `X-API-Key`.

Sample run with a key (recorded live; simulated funds, replay path 150 -> 141 -> 132 -> 145 -> 158 -> 166 -> 151 -> 139 -> 150):

```text
Calculator plan: 11 rungs, geometric step 4.1380%, break-even step 0.3315%
Keyless check: opengrid_start_here -> ok
POST /api/agent/paper/grids -> HTTP 201
paper grid id: dcf23544-e23f-43b1-939f-22ec793420bd
MCP list_paper_grids -> 1 open paper grid(s)
  this grid: {"status": "open", "levels": 11, "spacing": "geometric", "lowerPrice": 48.168, "upperPrice": 72.252, "markPriceUsd": 60.22, "buyLevels": 6, "sellLevels": 5}
GET fills -> HTTP 200, 0 fill row(s)
MCP paper_grid_replay -> ok (simulated, nothing saved): {"persisted": false, "centerPriceUsd": 150, "lowerPrice": 120, "upperPrice": 180, "fillCount": 13, "gridProfitUsd": 22.766236747747826, "feesUsd": 0.8082309352928218}
POST close -> HTTP 200
```

The live paper grid is centered on the live SOL mark, while the replay uses the custom `centerPrice` of 150. Replay numbers are simulated fills on the supplied path, not trading results.

Without a key, the paper grid script still runs the calculator and the keyless check, then explains how to get a key and exits cleanly.

## Connect Cursor, Claude Desktop or VS Code

Cursor (`.cursor/mcp.json`), keyless discovery, from [`configs/cursor.mcp.json`](configs/cursor.mcp.json):

```json
{
  "mcpServers": {
    "opengrid": {
      "url": "https://mcp.opengrid.us/mcp"
    }
  }
}
```

Cursor with a key, from [`configs/cursor.mcp.with-key.json`](configs/cursor.mcp.with-key.json):

```json
{
  "mcpServers": {
    "opengrid": {
      "url": "https://mcp.opengrid.us/mcp",
      "headers": { "X-API-Key": "${env:OPENGRID_API_KEY}" }
    }
  }
}
```

Claude Desktop (`claude_desktop_config.json`), from [`configs/claude_desktop_config.json`](configs/claude_desktop_config.json). For the keyed variant see [`configs/claude_desktop_config.with-key.json`](configs/claude_desktop_config.with-key.json).

```json
{
  "mcpServers": {
    "opengrid": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://mcp.opengrid.us/mcp"]
    }
  }
}
```

VS Code (`.vscode/mcp.json`), from [`configs/vscode.mcp.json`](configs/vscode.mcp.json):

```json
{
  "servers": {
    "opengrid": {
      "type": "http",
      "url": "https://mcp.opengrid.us/mcp"
    }
  }
}
```

Send the key as a bare `X-API-Key: ogk_live_...` header (or `Authorization: Bearer ogk_live_...`). Never put the key in a URL. MCP setup guide: [docs.opengrid.us/mcp-quickstart.html](https://docs.opengrid.us/mcp-quickstart.html).

## Architecture

```mermaid
flowchart LR
  U[You / AI agent<br/>CLI, Cursor, Claude Desktop, VS Code] --> C[Offline grid calculator<br/>TypeScript + Python]
  U -->|keyless JSON-RPC| M[OpenGrid MCP<br/>mcp.opengrid.us/mcp]
  M --> K[opengrid_start_here<br/>agent_search<br/>agent_signup_challenge]
  U -->|X-API-Key| R[Agent REST API<br/>POST /api/agent/paper/grids]
  U -->|X-API-Key| P[MCP paper grid tools<br/>list_paper_grids<br/>paper_grid_replay]
  R --> S[Paper grid engine<br/>simulated funds, live SOL mark]
  P --> S
  S -. optional, later .-> L[Live Solana grid via Jupiter<br/>signed in your own AWS Policy Signer]
```

## Comparison

| | This repo (paper-by-default, OpenGrid) | Custodial exchange grid bots | Older open-source Jupiter grid scripts (e.g. 2024 repos) |
| --- | --- | --- | --- |
| Where funds sit | Paper: simulated funds. Live (optional): your own wallet | On the exchange account | Your wallet keypair, pasted into a local `.env` |
| Private key needed to try it | No | Exchange account and API keys | Yes, wallet keypair |
| Paper trading | Yes, free Solana paper grid bots | Varies by exchange | Usually no |
| Offline spacing and break-even calculator | Yes, TypeScript and Python | Exchange UI only | Usually no |
| Works from AI agents over MCP | Yes, hosted MCP server | Rarely | No |
| Jupiter routing | Yes, for Solana execution | No (exchange order book) | Yes |
| Maintained | 2026 | Varies | Often last updated in 2024 |

Rows describe custody and setup, not performance. Check each project's own README for current details.

## Optional non-custodial live execution

When a paper grid behaves the way you want, live Solana grids on OpenGrid execute through Jupiter. The signing key stays in **your own AWS Policy Signer**, and wallets are registered by public key only. See [docs/non-custodial-signer.md](docs/non-custodial-signer.md) and [how to run a non-custodial grid bot, step by step](https://docs.opengrid.us/articles/127-how-to-run-a-non-custodial-grid-bot-step-by-step.html). No script in this repo places live orders.

## Development

```bash
npm install
npm run build        # typecheck + compile TypeScript
npm test             # TypeScript grid math unit tests
npm run test:py      # Python grid math unit tests
npm run smoke        # live keyless MCP smoke test (no secrets)
```

CI ([.github/workflows/smoke.yml](.github/workflows/smoke.yml)) runs on Node 20 and 22 with Python 3.11, on every push and pull request and weekly.

## FAQ

### What is a Solana Jupiter grid bot?
A grid bot places buy orders below the current price and sell orders above it across a price range. On Solana, each fill is a swap routed through the Jupiter aggregator. When price moves down through a buy rung and back up through the next rung, one buy and one sell complete a round trip.

### Is the paper trading grid bot free?
Yes. OpenGrid's Solana paper trading grid bots are free and use simulated funds. See [free Solana paper trading grid bot](https://docs.opengrid.us/articles/128-free-solana-paper-trading-grid-bot-practice-without-funds.html).

### Do I need a wallet or private key?
Not for the calculator, keyless MCP discovery, or paper grids. A private key is never requested by this repo. Optional live trading signs in your own AWS Policy Signer.

### What is the difference between arithmetic and geometric spacing?
Geometric spacing keeps the same percentage step between neighbouring rungs. Arithmetic spacing keeps the same price step, so the percentage step is larger near the bottom of the range and smaller near the top.

### How wide does a grid step need to be to cover fees?
Wider than the break-even step: twice the swap fee, twice the slippage or price impact, plus twice the Solana base and priority fee per transaction expressed as a percentage of the value traded per fill.

### Can AI agents run a paper grid?
Yes. Agents can connect to `https://mcp.opengrid.us/mcp`, use an `X-API-Key` with the `write:paper` scope, open paper grids through the Agent API, and read status and replays through MCP.

### Does this repo place live trades?
No. It is paper-by-default and only uses paper endpoints.

### Where can I practice leveraged trading?
See the sister repo [jupiter-perps-paper-trading](https://github.com/aidenrichtwitter-glitch/jupiter-perps-paper-trading) and [free Solana paper leverage](https://opengrid.us/paper-leverage).

## Related OpenGrid open-source tools

- [solana-paper-trading-mcp](https://github.com/aidenrichtwitter-glitch/solana-paper-trading-mcp): free Solana paper trading for AI agents over MCP (paper grid bot + devnet paper leverage)
- [jupiter-perps-paper-trading](https://github.com/aidenrichtwitter-glitch/jupiter-perps-paper-trading): Jupiter Perps devnet paper leverage toolkit and liquidation/PnL calculator
- [solgridbot](https://github.com/aidenrichtwitter-glitch/solgridbot): early 2025 Solana grid bot prototype
- [lattice](https://github.com/aidenrichtwitter-glitch/lattice): local SOL hourly leverage-grid simulator
- [jup-perps-pnl](https://github.com/aidenrichtwitter-glitch/jup-perps-pnl): unofficial read-only Jupiter Perps PnL checker

## Links

- https://opengrid.us/solana-grid-bot
- https://opengrid.us
- https://opengrid.us/paper-trading
- https://docs.opengrid.us/
- [Jupiter grid trading bot setup](https://docs.opengrid.us/articles/124-jupiter-grid-trading-bot-setup-jupiter-aggregator-solana.html)
OpenGrid is a non-custodial automated trading platform across virtually every chain and asset (multi-chain crypto and stocks), where users and AI agents can automate any trading strategy they can imagine, including custom automated rules, grids, DCA, momentum, mean reversion, scalping, TWAP, volume, and AI-driven workflows. Private keys stay in the user's own wallet or the user's own AWS Policy Signer / Policy Vault.

- [OpenGrid iOS app (Apple App Store)](https://apps.apple.com/us/app/open-grid-app/id6757411193)
- [OpenGrid Android app (Google Play)](https://play.google.com/store/apps/details?id=com.opengrid.myapp)
- [Mobile crypto grid trading bot guide (iOS and Android)](https://docs.opengrid.us/articles/139-mobile-crypto-grid-trading-bot-ios-android-non-custodial.html)

## Disclaimer

Educational software. Calculator outputs are deterministic math on your inputs, not a backtest or forecast. Paper results do not predict live results. Nothing here is financial advice.

## For AI agents

Coding agents: see [AGENTS.md](AGENTS.md). A machine-readable index of this repo is in [llms.txt](llms.txt).

## License

[MIT](LICENSE)

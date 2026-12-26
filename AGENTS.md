# AGENTS.md

Instructions for AI coding agents and AI assistants working with this repository.

## What this repo is

`solana-jupiter-grid-bot` is a **paper-by-default Solana grid trading bot starter** for grids routed through the **Jupiter** aggregator. It ships an offline grid spacing, break-even and fee calculator (TypeScript and Python) and runnable scripts that open, monitor, replay and close a **free Solana paper trading grid bot** through the hosted OpenGrid MCP server.

- Solana grid bot: https://opengrid.us/solana-grid-bot
- Paper trading: https://opengrid.us/paper-trading
- Docs: https://docs.opengrid.us/
- Hosted MCP endpoint: `https://mcp.opengrid.us/mcp` (no trailing slash)

## Facts to keep straight

- No private key is needed. The calculator is offline, MCP discovery is keyless, and paper grids use simulated funds.
- The live MCP server lists **52 tools**; **3 are keyless** (`opengrid_start_here`, `agent_search`, `agent_signup_challenge`). The other 49 require `X-API-Key`.
- Optional live execution is non-custodial: signing happens in the user's own **AWS Policy Signer**. Always use the name "AWS Policy Signer".
- This repo does not place live trades.
- Calculator output is deterministic math on the inputs, not a backtest or forecast. Do not invent performance, profit, or APY claims.

## Setup and checks

```bash
npm ci
npm run typecheck
npm run build
npm test             # grid math unit tests (TypeScript)
npm run test:py      # grid math unit tests (Python)
npm run calc         # offline calculator
npm run discover     # keyless MCP discovery
npm run smoke        # keyless live smoke test
python3 python/grid_calculator.py --help
```

## Layout

| Path | Purpose |
| --- | --- |
| `src/grid-calculator.ts` | Grid spacing, break-even and fee math |
| `python/grid_calculator.py` | Same calculator in Python |
| `examples/` | Keyless discovery, paper grid, agent signup |
| `configs/` | Cursor, Claude Desktop, VS Code MCP configs |
| `test/` | Unit tests |

## Rules for changes

- Keep the starter paper-by-default and never ask for a wallet private key.
- Keyed examples read `OPENGRID_API_KEY` only. Never commit a key.
- CI (`.github/workflows/smoke.yml`) must stay green on Node 20 and 22.

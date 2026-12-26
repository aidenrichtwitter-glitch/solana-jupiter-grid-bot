import test from "node:test";
import assert from "node:assert/strict";
import { breakEvenStepPct, computeGrid, gridPrices, parseArgs } from "../src/grid-calculator.js";
import { parseMcpBody } from "../src/opengrid-mcp-client.js";

const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test("geometric rungs match the cheat sheet example (120..180, 11 rungs, 4.138% step)", () => {
  const p = gridPrices(120, 180, 11, "geometric");
  assert.equal(p.length, 11);
  near(p[0], 120);
  near(p[10], 180);
  near((p[1] / p[0] - 1) * 100, 4.138, 1e-3);
  for (let i = 2; i < p.length; i++) near(p[i] / p[i - 1], p[1] / p[0], 1e-12);
});

test("arithmetic rungs have a constant price step and a falling percent step", () => {
  const p = gridPrices(120, 180, 11, "arithmetic");
  near(p[1] - p[0], 6);
  near((p[1] / p[0] - 1) * 100, 5.0);
  near((p[10] / p[9] - 1) * 100, 3.4483, 1e-3);
});

test("break-even step follows 2*fee + 2*slippage + 2*network/value", () => {
  // network = (0.000005 + 0.0001) * 150 = 0.01575 USD; value 100 -> 0.0315%
  near(breakEvenStepPct(0.1, 0.05, 0.01575, 100), 0.3315, 1e-9);
  const r = computeGrid({});
  near(r.networkCostPerTxUsd, 0.01575, 1e-12);
  near(r.breakEvenStepPct, 0.3315, 1e-9);
  near(r.valuePerInterval, 100);
});

test("order sizes split capital equally across intervals", () => {
  const r = computeGrid({ investment: 1000, levels: 11 });
  for (const rung of r.rungs) {
    near(rung.orderQuote, 100);
    near(rung.orderBase, 100 / rung.price, 1e-12);
  }
  assert.equal(r.buyRungs, 6);
  assert.equal(r.sellRungs, 5);
  near(r.startBaseValueUsd + r.startQuoteUsd, 1000, 1e-9);
});

test("dense grids can fail to clear costs", () => {
  const r = computeGrid({ levels: 200, investment: 100 });
  assert.equal(r.geometric.clearsCostsAtMinStep, false);
  assert.ok(r.geometric.feeDragPctAtMinStep > 100);
});

test("invalid inputs are rejected", () => {
  assert.throws(() => computeGrid({ lower: 200, upper: 100 }));
  assert.throws(() => computeGrid({ price: 500 }));
  assert.throws(() => computeGrid({ levels: 1 }));
  assert.throws(() => computeGrid({ investment: 0 }));
});

test("CLI flags parse", () => {
  const a = parseArgs(["--lower", "100", "--spacing", "arithmetic", "--json"]);
  assert.equal(a.inputs.lower, 100);
  assert.equal(a.inputs.spacing, "arithmetic");
  assert.equal(a.json, true);
  assert.throws(() => parseArgs(["--spacing", "weird"]));
});

test("MCP body parser handles JSON and SSE", () => {
  assert.deepEqual(parseMcpBody('{"jsonrpc":"2.0","id":1,"result":{}}', "application/json").length, 1);
  const sse = parseMcpBody('event: message\ndata: {"jsonrpc":"2.0","id":2,"result":{"ok":true}}\n\n', "text/event-stream");
  assert.equal(sse[0].result.ok, true);
});

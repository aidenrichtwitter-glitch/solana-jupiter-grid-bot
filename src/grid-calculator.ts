/**
 * Jupiter Grid Spacing, Break-Even & Fee Calculator (offline, zero dependencies).
 *
 * Formulas follow the OpenGrid grid formula cheat sheet:
 * https://docs.opengrid.us/tools/grid-and-perps-formula-cheat-sheet.html
 *
 *   Geometric ratio:  r = (U / L) ^ (1 / (N - 1));  P_i = L * r ^ i
 *   Arithmetic step:  d = (U - L) / (N - 1);        P_i = L + i * d
 *   Break-even step (%) = 2*swapFee(%) + 2*slippage(%) + 2*networkCostPerTx / valuePerInterval * 100
 *
 * Every output is deterministic math on your inputs. It is not a backtest or a forecast.
 */

export type Spacing = "arithmetic" | "geometric";
export type Side = "buy" | "sell" | "mid";

export interface GridInputs {
  lower: number;
  upper: number;
  /** Number of price lines (rungs). Intervals = levels - 1. */
  levels: number;
  /** Current / start price. Must be inside [lower, upper]. */
  price: number;
  /** Total capital in quote currency (e.g. USDC). Split equally across intervals. */
  investment: number;
  spacing: Spacing;
  /** Swap fee per side, percent (e.g. 0.10 for 0.10%). Editable: use your route's fee. */
  swapFeePct: number;
  /** Expected slippage / price impact per side, percent. */
  slippagePct: number;
  /** Solana base fee per transaction, in SOL (5,000 lamports per signature = 0.000005). */
  baseFeeSol: number;
  /** Solana priority fee per transaction, in SOL. */
  priorityFeeSol: number;
  /** SOL price in USD, used to convert network fees. */
  solPriceUsd: number;
}

export const DEFAULTS: GridInputs = {
  lower: 120,
  upper: 180,
  levels: 11,
  price: 150,
  investment: 1000,
  spacing: "geometric",
  swapFeePct: 0.1,
  slippagePct: 0.05,
  baseFeeSol: 0.000005,
  priorityFeeSol: 0.0001,
  solPriceUsd: 150,
};

export interface Rung {
  index: number;
  price: number;
  /** Percent step from the previous rung (null for the first rung). */
  stepPctFromPrev: number | null;
  side: Side;
  /** Quote value allocated to the order at this rung. */
  orderQuote: number;
  /** Base quantity the order represents at this rung price. */
  orderBase: number;
}

export interface SpacingSummary {
  spacing: Spacing;
  minStepPct: number;
  maxStepPct: number;
  clearsCostsAtMinStep: boolean;
  netPerRoundTripAtMinStep: number;
  feeDragPctAtMinStep: number;
}

export interface GridResult {
  inputs: GridInputs;
  intervals: number;
  valuePerInterval: number;
  networkCostPerTxUsd: number;
  breakEvenStepPct: number;
  rungs: Rung[];
  buyRungs: number;
  sellRungs: number;
  /** Base inventory a standard grid holds at start: one interval of base for each sell rung. */
  startBaseQty: number;
  startBaseValueUsd: number;
  startQuoteUsd: number;
  arithmetic: SpacingSummary;
  geometric: SpacingSummary;
}

export function gridPrices(lower: number, upper: number, levels: number, spacing: Spacing): number[] {
  if (!(lower > 0)) throw new Error("lower must be > 0");
  if (!(upper > lower)) throw new Error("upper must be greater than lower");
  if (!Number.isInteger(levels) || levels < 2 || levels > 200) throw new Error("levels must be an integer from 2 to 200");
  const out: number[] = [];
  if (spacing === "geometric") {
    const r = Math.pow(upper / lower, 1 / (levels - 1));
    for (let i = 0; i < levels; i++) out.push(lower * Math.pow(r, i));
  } else {
    const d = (upper - lower) / (levels - 1);
    for (let i = 0; i < levels; i++) out.push(lower + i * d);
  }
  out[0] = lower;
  out[levels - 1] = upper;
  return out;
}

function steps(prices: number[]): number[] {
  const s: number[] = [];
  for (let i = 1; i < prices.length; i++) s.push((prices[i] / prices[i - 1] - 1) * 100);
  return s;
}

export function breakEvenStepPct(swapFeePct: number, slippagePct: number, networkCostPerTxUsd: number, valuePerInterval: number): number {
  return 2 * swapFeePct + 2 * slippagePct + (2 * networkCostPerTxUsd / valuePerInterval) * 100;
}

function summarize(spacing: Spacing, inp: GridInputs, be: number, value: number): SpacingSummary {
  const st = steps(gridPrices(inp.lower, inp.upper, inp.levels, spacing));
  const minStepPct = Math.min(...st);
  const maxStepPct = Math.max(...st);
  return {
    spacing,
    minStepPct,
    maxStepPct,
    clearsCostsAtMinStep: minStepPct > be,
    netPerRoundTripAtMinStep: (value * (minStepPct - be)) / 100,
    feeDragPctAtMinStep: (be / minStepPct) * 100,
  };
}

export function computeGrid(partial: Partial<GridInputs> = {}): GridResult {
  const inp: GridInputs = { ...DEFAULTS, ...partial };
  if (!(inp.price >= inp.lower && inp.price <= inp.upper)) throw new Error("price must be inside [lower, upper]");
  if (!(inp.investment > 0)) throw new Error("investment must be > 0");
  for (const k of ["swapFeePct", "slippagePct", "baseFeeSol", "priorityFeeSol"] as const) {
    if (!(inp[k] >= 0)) throw new Error(k + " must be >= 0");
  }
  if (!(inp.solPriceUsd >= 0)) throw new Error("solPriceUsd must be >= 0");

  const prices = gridPrices(inp.lower, inp.upper, inp.levels, inp.spacing);
  const intervals = inp.levels - 1;
  const valuePerInterval = inp.investment / intervals;
  const networkCostPerTxUsd = (inp.baseFeeSol + inp.priorityFeeSol) * inp.solPriceUsd;
  const be = breakEvenStepPct(inp.swapFeePct, inp.slippagePct, networkCostPerTxUsd, valuePerInterval);

  const eps = 1e-9;
  const rungs: Rung[] = prices.map((p, i) => {
    const side: Side = p < inp.price * (1 - eps) ? "buy" : p > inp.price * (1 + eps) ? "sell" : "mid";
    return {
      index: i,
      price: p,
      stepPctFromPrev: i === 0 ? null : (p / prices[i - 1] - 1) * 100,
      side,
      orderQuote: valuePerInterval,
      orderBase: valuePerInterval / p,
    };
  });
  const sellRungs = rungs.filter((r) => r.side === "sell").length;
  const buyRungs = rungs.filter((r) => r.side === "buy").length;
  const startBaseQty = rungs.filter((r) => r.side === "sell").reduce((a, r) => a + r.orderBase, 0);

  return {
    inputs: inp,
    intervals,
    valuePerInterval,
    networkCostPerTxUsd,
    breakEvenStepPct: be,
    rungs,
    buyRungs,
    sellRungs,
    startBaseQty,
    startBaseValueUsd: startBaseQty * inp.price,
    startQuoteUsd: inp.investment - startBaseQty * inp.price,
    arithmetic: summarize("arithmetic", inp, be, valuePerInterval),
    geometric: summarize("geometric", inp, be, valuePerInterval),
  };
}

const f = (n: number, d = 4) => n.toFixed(d);

export function formatGrid(res: GridResult): string {
  const i = res.inputs;
  const lines: string[] = [];
  lines.push("Jupiter Grid Spacing, Break-Even & Fee Calculator (offline math, not a backtest)");
  lines.push(`Range ${i.lower} - ${i.upper} | ${i.levels} rungs (${res.intervals} intervals) | ${i.spacing} spacing | start price ${i.price} | capital ${i.investment}`);
  lines.push(`Value per interval: ${f(res.valuePerInterval, 2)}`);
  lines.push(`Network cost per tx: ${f(res.networkCostPerTxUsd, 6)} USD (base ${i.baseFeeSol} + priority ${i.priorityFeeSol} SOL at ${i.solPriceUsd} USD)`);
  lines.push(`Costs: swap fee ${i.swapFeePct}% per side, slippage ${i.slippagePct}% per side`);
  lines.push(`Break-even step: ${f(res.breakEvenStepPct)}%`);
  for (const s of [res.arithmetic, res.geometric]) {
    const verdict = s.clearsCostsAtMinStep ? "clears costs" : "DOES NOT clear costs";
    lines.push(`${s.spacing.padEnd(10)} step ${f(s.minStepPct)}% - ${f(s.maxStepPct)}% | smallest step ${verdict} | net per round trip at smallest step ${f(s.netPerRoundTripAtMinStep)} | fee drag ${f(s.feeDragPctAtMinStep, 2)}%`);
  }
  lines.push(`Start inventory: ${res.buyRungs} buy rungs, ${res.sellRungs} sell rungs | base ${f(res.startBaseQty, 6)} (~${f(res.startBaseValueUsd, 2)}) + quote ${f(res.startQuoteUsd, 2)}`);
  lines.push("");
  lines.push("idx  price         step%     side  order(quote)  order(base)");
  for (const r of res.rungs) {
    lines.push(
      String(r.index).padEnd(5) +
        f(r.price, 6).padEnd(14) +
        (r.stepPctFromPrev === null ? "-" : f(r.stepPctFromPrev)).padEnd(10) +
        r.side.padEnd(6) +
        f(r.orderQuote, 2).padEnd(14) +
        f(r.orderBase, 6),
    );
  }
  return lines.join("\n");
}

/** Parse --key value CLI flags into GridInputs overrides. */
export function parseArgs(argv: string[]): { inputs: Partial<GridInputs>; json: boolean; help: boolean } {
  const inputs: Partial<GridInputs> = {};
  let json = false;
  let help = false;
  const num: Record<string, keyof GridInputs> = {
    "--lower": "lower",
    "--upper": "upper",
    "--levels": "levels",
    "--price": "price",
    "--investment": "investment",
    "--swap-fee": "swapFeePct",
    "--slippage": "slippagePct",
    "--base-fee-sol": "baseFeeSol",
    "--priority-fee-sol": "priorityFeeSol",
    "--sol-price": "solPriceUsd",
  };
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    if (a === "--json") json = true;
    else if (a === "--help" || a === "-h") help = true;
    else if (a === "--spacing") {
      const v = argv[++k];
      if (v !== "arithmetic" && v !== "geometric") throw new Error("--spacing must be arithmetic or geometric");
      inputs.spacing = v;
    } else if (a in num) {
      const v = Number(argv[++k]);
      if (!Number.isFinite(v)) throw new Error(a + " needs a number");
      (inputs as Record<string, unknown>)[num[a]] = v;
    } else throw new Error("Unknown argument: " + a);
  }
  return { inputs, json, help };
}

export const HELP = `Usage: grid calculator [options]

  --lower N             lower bound of the grid range (default ${DEFAULTS.lower})
  --upper N             upper bound (default ${DEFAULTS.upper})
  --levels N            number of price rungs, 2..200 (default ${DEFAULTS.levels})
  --price N             current/start price inside the range (default ${DEFAULTS.price})
  --investment N        total capital in quote currency (default ${DEFAULTS.investment})
  --spacing S           arithmetic | geometric (default ${DEFAULTS.spacing})
  --swap-fee PCT        swap fee per side in percent (default ${DEFAULTS.swapFeePct}, example value)
  --slippage PCT        slippage / price impact per side in percent (default ${DEFAULTS.slippagePct})
  --base-fee-sol N      Solana base fee per tx in SOL (default ${DEFAULTS.baseFeeSol})
  --priority-fee-sol N  Solana priority fee per tx in SOL (default ${DEFAULTS.priorityFeeSol})
  --sol-price N         SOL price in USD (default ${DEFAULTS.solPriceUsd})
  --json                print JSON instead of a table
`;

/** Offline grid calculator CLI. Run: npm run calc -- --lower 120 --upper 180 --levels 11 */
import { computeGrid, formatGrid, parseArgs, HELP } from "../src/grid-calculator.js";

declare const process: { argv: string[]; exitCode?: number; stdout: { write(s: string): void } };

try {
  const { inputs, json, help } = parseArgs(process.argv.slice(2));
  if (help) {
    process.stdout.write(HELP);
  } else {
    const res = computeGrid(inputs);
    console.log(json ? JSON.stringify(res, null, 2) : formatGrid(res));
  }
} catch (e: any) {
  console.error("Error:", e?.message ?? e);
  process.exitCode = 1;
}

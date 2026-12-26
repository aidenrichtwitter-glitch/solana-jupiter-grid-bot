#!/usr/bin/env python3
"""Jupiter Grid Spacing, Break-Even & Fee Calculator (offline, standard library only).

Formulas follow the OpenGrid grid formula cheat sheet:
https://docs.opengrid.us/tools/grid-and-perps-formula-cheat-sheet.html

  Geometric ratio:  r = (U / L) ** (1 / (N - 1));  P_i = L * r ** i
  Arithmetic step:  d = (U - L) / (N - 1);        P_i = L + i * d
  Break-even step (%) = 2*swap_fee(%) + 2*slippage(%) + 2*network_cost_per_tx / value_per_interval * 100

Every output is deterministic math on your inputs. It is not a backtest or a forecast.
"""

from __future__ import annotations

import argparse
import json
from typing import Any, Dict, List, Optional

DEFAULTS: Dict[str, Any] = {
    "lower": 120.0,
    "upper": 180.0,
    "levels": 11,
    "price": 150.0,
    "investment": 1000.0,
    "spacing": "geometric",
    "swap_fee_pct": 0.10,
    "slippage_pct": 0.05,
    "base_fee_sol": 0.000005,
    "priority_fee_sol": 0.0001,
    "sol_price_usd": 150.0,
}


def grid_prices(lower: float, upper: float, levels: int, spacing: str) -> List[float]:
    if not lower > 0:
        raise ValueError("lower must be > 0")
    if not upper > lower:
        raise ValueError("upper must be greater than lower")
    if int(levels) != levels or levels < 2 or levels > 200:
        raise ValueError("levels must be an integer from 2 to 200")
    levels = int(levels)
    if spacing == "geometric":
        r = (upper / lower) ** (1 / (levels - 1))
        out = [lower * r ** i for i in range(levels)]
    elif spacing == "arithmetic":
        d = (upper - lower) / (levels - 1)
        out = [lower + i * d for i in range(levels)]
    else:
        raise ValueError("spacing must be arithmetic or geometric")
    out[0] = lower
    out[-1] = upper
    return out


def _steps(prices: List[float]) -> List[float]:
    return [(prices[i] / prices[i - 1] - 1) * 100 for i in range(1, len(prices))]


def break_even_step_pct(swap_fee_pct: float, slippage_pct: float, network_cost_per_tx: float, value_per_interval: float) -> float:
    return 2 * swap_fee_pct + 2 * slippage_pct + (2 * network_cost_per_tx / value_per_interval) * 100


def _summarize(spacing: str, p: Dict[str, Any], be: float, value: float) -> Dict[str, Any]:
    st = _steps(grid_prices(p["lower"], p["upper"], p["levels"], spacing))
    mn, mx = min(st), max(st)
    return {
        "spacing": spacing,
        "min_step_pct": mn,
        "max_step_pct": mx,
        "clears_costs_at_min_step": mn > be,
        "net_per_round_trip_at_min_step": value * (mn - be) / 100,
        "fee_drag_pct_at_min_step": be / mn * 100,
    }


def compute_grid(**overrides: Any) -> Dict[str, Any]:
    p = dict(DEFAULTS)
    for k, v in overrides.items():
        if v is not None:
            if k not in p:
                raise ValueError(f"unknown input {k}")
            p[k] = v
    p["levels"] = int(p["levels"])
    if not (p["lower"] <= p["price"] <= p["upper"]):
        raise ValueError("price must be inside [lower, upper]")
    if not p["investment"] > 0:
        raise ValueError("investment must be > 0")
    for k in ("swap_fee_pct", "slippage_pct", "base_fee_sol", "priority_fee_sol", "sol_price_usd"):
        if p[k] < 0:
            raise ValueError(f"{k} must be >= 0")

    prices = grid_prices(p["lower"], p["upper"], p["levels"], p["spacing"])
    intervals = p["levels"] - 1
    value = p["investment"] / intervals
    network = (p["base_fee_sol"] + p["priority_fee_sol"]) * p["sol_price_usd"]
    be = break_even_step_pct(p["swap_fee_pct"], p["slippage_pct"], network, value)

    eps = 1e-9
    rungs = []
    for i, px in enumerate(prices):
        if px < p["price"] * (1 - eps):
            side = "buy"
        elif px > p["price"] * (1 + eps):
            side = "sell"
        else:
            side = "mid"
        rungs.append({
            "index": i,
            "price": px,
            "step_pct_from_prev": None if i == 0 else (px / prices[i - 1] - 1) * 100,
            "side": side,
            "order_quote": value,
            "order_base": value / px,
        })
    sells = [r for r in rungs if r["side"] == "sell"]
    start_base = sum(r["order_base"] for r in sells)
    return {
        "inputs": p,
        "intervals": intervals,
        "value_per_interval": value,
        "network_cost_per_tx_usd": network,
        "break_even_step_pct": be,
        "rungs": rungs,
        "buy_rungs": sum(1 for r in rungs if r["side"] == "buy"),
        "sell_rungs": len(sells),
        "start_base_qty": start_base,
        "start_base_value_usd": start_base * p["price"],
        "start_quote_usd": p["investment"] - start_base * p["price"],
        "arithmetic": _summarize("arithmetic", p, be, value),
        "geometric": _summarize("geometric", p, be, value),
    }


def format_grid(res: Dict[str, Any]) -> str:
    p = res["inputs"]
    L: List[str] = []
    L.append("Jupiter Grid Spacing, Break-Even & Fee Calculator (offline math, not a backtest)")
    L.append(f"Range {p['lower']:g} - {p['upper']:g} | {p['levels']} rungs ({res['intervals']} intervals) | {p['spacing']} spacing | start price {p['price']:g} | capital {p['investment']:g}")
    L.append(f"Value per interval: {res['value_per_interval']:.2f}")
    L.append(f"Network cost per tx: {res['network_cost_per_tx_usd']:.6f} USD (base {p['base_fee_sol']:g} + priority {p['priority_fee_sol']:g} SOL at {p['sol_price_usd']:g} USD)")
    L.append(f"Costs: swap fee {p['swap_fee_pct']:g}% per side, slippage {p['slippage_pct']:g}% per side")
    L.append(f"Break-even step: {res['break_even_step_pct']:.4f}%")
    for s in (res["arithmetic"], res["geometric"]):
        verdict = "clears costs" if s["clears_costs_at_min_step"] else "DOES NOT clear costs"
        L.append(f"{s['spacing']:<10} step {s['min_step_pct']:.4f}% - {s['max_step_pct']:.4f}% | smallest step {verdict} | net per round trip at smallest step {s['net_per_round_trip_at_min_step']:.4f} | fee drag {s['fee_drag_pct_at_min_step']:.2f}%")
    L.append(f"Start inventory: {res['buy_rungs']} buy rungs, {res['sell_rungs']} sell rungs | base {res['start_base_qty']:.6f} (~{res['start_base_value_usd']:.2f}) + quote {res['start_quote_usd']:.2f}")
    L.append("")
    L.append(f"{'idx':<5}{'price':<14}{'step%':<10}{'side':<6}{'order(quote)':<14}order(base)")
    for r in res["rungs"]:
        step = "-" if r["step_pct_from_prev"] is None else f"{r['step_pct_from_prev']:.4f}"
        L.append(f"{r['index']:<5}{r['price']:<14.6f}{step:<10}{r['side']:<6}{r['order_quote']:<14.2f}{r['order_base']:.6f}")
    return "\n".join(L)


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="Offline Jupiter grid spacing, break-even and fee calculator")
    ap.add_argument("--lower", type=float)
    ap.add_argument("--upper", type=float)
    ap.add_argument("--levels", type=int)
    ap.add_argument("--price", type=float)
    ap.add_argument("--investment", type=float)
    ap.add_argument("--spacing", choices=["arithmetic", "geometric"])
    ap.add_argument("--swap-fee", type=float, dest="swap_fee_pct")
    ap.add_argument("--slippage", type=float, dest="slippage_pct")
    ap.add_argument("--base-fee-sol", type=float)
    ap.add_argument("--priority-fee-sol", type=float)
    ap.add_argument("--sol-price", type=float, dest="sol_price_usd")
    ap.add_argument("--json", action="store_true")
    a = vars(ap.parse_args(argv))
    as_json = a.pop("json")
    try:
        res = compute_grid(**a)
    except ValueError as e:
        ap.error(str(e))
    print(json.dumps(res, indent=2) if as_json else format_grid(res))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

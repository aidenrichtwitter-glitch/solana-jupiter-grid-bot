"""Unit tests for the offline grid calculator and MCP body parser. Run: python3 -m unittest discover -s test -p 'test_*.py'"""

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "python"))
from grid_calculator import break_even_step_pct, compute_grid, grid_prices  # noqa: E402
from opengrid_client import parse_mcp_body  # noqa: E402


class GridMathTests(unittest.TestCase):
    def test_geometric(self):
        p = grid_prices(120, 180, 11, "geometric")
        self.assertEqual(len(p), 11)
        self.assertAlmostEqual(p[0], 120)
        self.assertAlmostEqual(p[-1], 180)
        self.assertAlmostEqual((p[1] / p[0] - 1) * 100, 4.138, places=3)
        ratios = [p[i] / p[i - 1] for i in range(1, len(p))]
        for r in ratios:
            self.assertAlmostEqual(r, ratios[0], places=12)

    def test_arithmetic(self):
        p = grid_prices(120, 180, 11, "arithmetic")
        self.assertAlmostEqual(p[1] - p[0], 6)
        self.assertAlmostEqual((p[1] / p[0] - 1) * 100, 5.0)
        self.assertAlmostEqual((p[10] / p[9] - 1) * 100, 3.4483, places=3)

    def test_break_even(self):
        self.assertAlmostEqual(break_even_step_pct(0.1, 0.05, 0.01575, 100), 0.3315, places=9)
        r = compute_grid()
        self.assertAlmostEqual(r["network_cost_per_tx_usd"], 0.01575, places=12)
        self.assertAlmostEqual(r["break_even_step_pct"], 0.3315, places=9)
        self.assertAlmostEqual(r["value_per_interval"], 100)

    def test_order_sizes(self):
        r = compute_grid(investment=1000, levels=11)
        for rung in r["rungs"]:
            self.assertAlmostEqual(rung["order_quote"], 100)
            self.assertAlmostEqual(rung["order_base"], 100 / rung["price"], places=12)
        self.assertEqual(r["buy_rungs"], 6)
        self.assertEqual(r["sell_rungs"], 5)
        self.assertAlmostEqual(r["start_base_value_usd"] + r["start_quote_usd"], 1000, places=9)

    def test_dense_grid_fails_costs(self):
        r = compute_grid(levels=200, investment=100)
        self.assertFalse(r["geometric"]["clears_costs_at_min_step"])
        self.assertGreater(r["geometric"]["fee_drag_pct_at_min_step"], 100)

    def test_invalid(self):
        for bad in ({"lower": 200, "upper": 100}, {"price": 500}, {"levels": 1}, {"investment": 0}):
            with self.assertRaises(ValueError):
                compute_grid(**bad)

    def test_mcp_parser(self):
        self.assertEqual(len(parse_mcp_body('{"jsonrpc":"2.0","id":1,"result":{}}', "application/json")), 1)
        sse = parse_mcp_body('event: message\ndata: {"jsonrpc":"2.0","id":2,"result":{"ok":true}}\n\n', "text/event-stream")
        self.assertTrue(sse[0]["result"]["ok"])


if __name__ == "__main__":
    unittest.main()

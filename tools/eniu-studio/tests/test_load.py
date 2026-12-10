"""Pruebas del simulador de carga sin servidor."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from eniu_studio import load  # noqa: E402


class LoadMathTestCase(unittest.TestCase):
    def test_percentile_is_nearest_rank(self):
        values = list(range(1, 101))
        self.assertEqual(load.percentile(values, 50), 50)
        self.assertEqual(load.percentile(values, 95), 95)
        self.assertEqual(load.percentile(values, 100), 100)
        self.assertIsNone(load.percentile([], 50))

    def test_stages_parse(self):
        stages = load.Stage.parse("60:10:30, 120:20:5")
        self.assertEqual([(s.seconds, s.diners_per_min, s.browsers_per_min) for s in stages], [(60, 10, 30), (120, 20, 5)])
        with self.assertRaises(ValueError):
            load.Stage.parse("60:10")

    def test_recorder_counts_errors_and_rate_limits_apart(self):
        recorder = load.Recorder()
        for status, ms in ((200, 10), (200, 20), (500, 30), (429, 5), (0, 100)):
            recorder.call("ruta", status, ms)
        row = recorder.summary(None, 10)["routes"]["ruta"]
        self.assertEqual((row["calls"], row["errors"], row["rate_limited"]), (5, 2, 1))
        self.assertEqual(row["per_second"], 0.5)

    def test_polling_dominates_a_restaurant_day(self):
        usage = load.Usage(hours_open=12, devices=2, orders_per_day=60, menu_views_per_day=150)
        day = usage.requests_per_day()
        self.assertEqual(day["pedidos en vivo"], 2 * 12 * 3600 // 5)
        self.assertGreater(day["pedidos en vivo"], day["pedidos"] + day["menú"])

    def test_cost_splits_the_server_between_businesses(self):
        result = load.cost_per_business(load.Usage(), capacity_rps=20, monthly_infra_usd=13, headroom=0.5)
        self.assertGreaterEqual(result["businesses_per_server"], 1)
        self.assertAlmostEqual(result["usd_per_business_month"], 13 / result["businesses_per_server"], places=2)

    def test_price_keeps_the_margin_after_fees(self):
        price = load.price_for(1.0, store_fee=0.15, card_fee=0, card_fixed_usd=0, target_margin=0.7)
        self.assertAlmostEqual(price * (1 - 0.15) - 1.0, 0.7 * price, places=1)
        with self.assertRaises(ValueError):
            load.price_for(1.0, store_fee=0.3, target_margin=0.8)


if __name__ == "__main__":
    unittest.main()

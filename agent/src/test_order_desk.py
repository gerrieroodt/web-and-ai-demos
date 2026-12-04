#!/usr/bin/env python3
"""Tests for the Order Desk MCP server. Run:  python3 -m unittest -v test_order_desk"""
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

import order_desk_server as ods

HERE = os.path.dirname(os.path.abspath(__file__))


class Base(unittest.TestCase):
    def setUp(self):
        self.work = tempfile.mkdtemp(prefix="order_desk_test_")
        self.data = os.path.join(self.work, "shop_data.json")
        shutil.copy(os.path.join(HERE, "shop_data.json"), self.data)
        self.server = ods.Server(ods.Desk(self.data), log=io.StringIO())
        self.n = 0

    def tearDown(self):
        shutil.rmtree(self.work)

    def rpc(self, method, params=None):
        self.n += 1
        msg = {"jsonrpc": "2.0", "id": self.n, "method": method}
        if params is not None:
            msg["params"] = params
        answer = json.loads(self.server.handle_line(json.dumps(msg)))
        self.assertEqual(answer["id"], self.n)
        return answer

    def call(self, name, **arguments):
        return self.rpc("tools/call", {"name": name, "arguments": arguments})["result"]

    def stored(self):
        with open(self.data, encoding="utf-8") as f:
            return json.load(f)


class Protocol(Base):
    def test_initialize_echoes_a_supported_version(self):
        r = self.rpc("initialize", {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "t"}})
        self.assertEqual(r["result"]["protocolVersion"], "2025-03-26")
        self.assertIn("tools", r["result"]["capabilities"])

    def test_initialize_offers_its_newest_version_for_an_unknown_one(self):
        r = self.rpc("initialize", {"protocolVersion": "1999-01-01"})
        self.assertEqual(r["result"]["protocolVersion"], ods.PROTOCOL_VERSIONS[0])

    def test_notification_gets_no_answer(self):
        self.assertIsNone(self.server.handle_line('{"jsonrpc":"2.0","method":"notifications/initialized"}'))

    def test_unknown_notification_gets_no_answer(self):
        self.assertIsNone(self.server.handle_line('{"jsonrpc":"2.0","method":"nope"}'))

    def test_ping(self):
        self.assertEqual(self.rpc("ping")["result"], {})

    def test_unknown_method(self):
        self.assertEqual(self.rpc("resources/list")["error"]["code"], -32601)

    def test_broken_json(self):
        r = json.loads(self.server.handle_line('{"jsonrpc": '))
        self.assertEqual(r["error"]["code"], -32700)
        self.assertIsNone(r["id"])

    def test_not_a_request(self):
        for line in ('[1,2]', '{"id":1}', '{"jsonrpc":"1.0","id":1,"method":"ping"}', '"hi"'):
            self.assertEqual(json.loads(self.server.handle_line(line))["error"]["code"], -32600, line)

    def test_tools_list_has_schemas_with_real_patterns(self):
        tools = self.rpc("tools/list")["result"]["tools"]
        self.assertEqual([t["name"] for t in tools], ["find_products", "check_stock", "get_order", "place_order"])
        for t in tools:
            self.assertEqual(t["inputSchema"]["type"], "object")
            self.assertTrue(t["description"])
        self.assertTrue(tools[1]["inputSchema"]["properties"]["sku"]["pattern"].startswith("^"))

    def test_unknown_tool_is_a_protocol_error(self):
        self.assertEqual(self.rpc("tools/call", {"name": "drop_tables", "arguments": {}})["error"]["code"], -32602)


class Tools(Base):
    def test_find_products(self):
        r = self.call("find_products", query="earl grey")
        self.assertFalse(r["isError"])
        self.assertEqual([p["sku"] for p in r["structuredContent"]["products"]], ["TEA-EG-100", "TEA-EG-250"])
        self.assertEqual(json.loads(r["content"][0]["text"]), r["structuredContent"])

    def test_find_products_in_stock_only(self):
        self.assertEqual(self.call("find_products", query="rooibos")["structuredContent"]["count"], 1)
        self.assertEqual(self.call("find_products", query="rooibos", in_stock_only=True)["structuredContent"]["count"], 0)

    def test_check_stock(self):
        self.assertTrue(self.call("check_stock", sku="POT-GL-600", quantity=3)["structuredContent"]["can_supply"])
        self.assertFalse(self.call("check_stock", sku="POT-GL-600", quantity=4)["structuredContent"]["can_supply"])

    def test_unknown_product(self):
        r = self.call("check_stock", sku="ZZZ-ZZ-999", quantity=1)
        self.assertTrue(r["isError"])
        self.assertIn("find_products", r["content"][0]["text"])

    def test_get_order(self):
        self.assertEqual(self.call("get_order", order_id="PW-1002")["structuredContent"]["total_cents"], 3040)
        self.assertTrue(self.call("get_order", order_id="PW-4242")["isError"])

    def test_place_order_stores_and_reserves(self):
        r = self.call("place_order", customer="Test Person", idempotency_key="key-00001",
                      lines=[{"sku": "TEA-EG-100", "quantity": 2}, {"sku": "TIN-ST-001", "quantity": 1}])
        o = r["structuredContent"]
        self.assertEqual((o["order_id"], o["total_cents"], o["replayed"]), ("PW-1003", 2 * 890 + 550, False))
        d = self.stored()
        self.assertEqual(d["orders"][-1]["order_id"], "PW-1003")
        self.assertEqual(next(p for p in d["products"] if p["sku"] == "TEA-EG-100")["stock"], 40)
        self.assertEqual(d["next_order_number"], 1004)

    def test_retry_with_the_same_key_makes_no_second_order(self):
        args = dict(customer="Test Person", idempotency_key="key-00002", lines=[{"sku": "TEA-SN-100", "quantity": 1}])
        first = self.call("place_order", **args)["structuredContent"]
        again = self.call("place_order", **args)["structuredContent"]
        self.assertEqual(first["order_id"], again["order_id"])
        self.assertTrue(again["replayed"])
        d = self.stored()
        self.assertEqual(len(d["orders"]), 3)
        self.assertEqual(next(p for p in d["products"] if p["sku"] == "TEA-SN-100")["stock"], 17)

    def test_the_key_survives_a_restart(self):
        args = dict(customer="Test Person", idempotency_key="key-00003", lines=[{"sku": "TEA-SN-100", "quantity": 1}])
        first = self.call("place_order", **args)["structuredContent"]
        self.server = ods.Server(ods.Desk(self.data), log=io.StringIO())
        self.assertEqual(self.call("place_order", **args)["structuredContent"]["order_id"], first["order_id"])

    def test_not_enough_stock_changes_nothing(self):
        before = self.stored()
        r = self.call("place_order", customer="Test Person", idempotency_key="key-00004",
                      lines=[{"sku": "TIN-ST-001", "quantity": 1}, {"sku": "POT-GL-600", "quantity": 5}])
        self.assertTrue(r["isError"])
        self.assertIn("only 3 in stock", r["content"][0]["text"])
        self.assertEqual(self.stored(), before)

    def test_split_lines_of_one_product_are_added_up(self):
        r = self.call("place_order", customer="Test Person", idempotency_key="key-00005",
                      lines=[{"sku": "POT-GL-600", "quantity": 2}, {"sku": "POT-GL-600", "quantity": 2}])
        self.assertTrue(r["isError"])

    def test_business_limit_per_product(self):
        r = self.call("place_order", customer="Test Person", idempotency_key="key-00006",
                      lines=[{"sku": "TIN-ST-001", "quantity": 21}])
        self.assertTrue(r["isError"])
        self.assertIn("at most 20", r["content"][0]["text"])

    def test_bad_arguments_never_reach_the_data(self):
        before = self.stored()
        bad = [
            ("check_stock", {"sku": "TEA-EG-100", "quantity": "two"}),
            ("check_stock", {"sku": "TEA-EG-100", "quantity": True}),
            ("check_stock", {"sku": "TEA-EG-100", "quantity": 0}),
            ("check_stock", {"sku": "tea-eg-100", "quantity": 1}),
            ("check_stock", {"sku": "TEA-EG-100", "quantity": 1, "warehouse": "north"}),
            ("check_stock", {"quantity": 1}),
            ("find_products", {"query": " "}),
            ("get_order", {"order_id": "1002"}),
            ("place_order", {"customer": "X Y", "lines": [], "idempotency_key": "key-00007"}),
            ("place_order", {"customer": "X Y", "lines": [{"sku": "TIN-ST-001"}], "idempotency_key": "key-00007"}),
            ("place_order", {"customer": "X Y", "lines": [{"sku": "TIN-ST-001", "quantity": 1}], "idempotency_key": "k"}),
            ("place_order", {"customer": "X Y", "lines": "TIN-ST-001", "idempotency_key": "key-00007"}),
        ]
        for name, arguments in bad:
            r = self.rpc("tools/call", {"name": name, "arguments": arguments})["result"]
            self.assertTrue(r["isError"], (name, arguments))
        self.assertEqual(self.stored(), before)


class OverStdio(unittest.TestCase):
    def test_a_real_process_answers_line_by_line_and_keeps_stdout_clean(self):
        work = tempfile.mkdtemp(prefix="order_desk_test_")
        try:
            data = os.path.join(work, "shop_data.json")
            shutil.copy(os.path.join(HERE, "shop_data.json"), data)
            lines = ['{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}',
                     '{"jsonrpc":"2.0","method":"notifications/initialized"}', '', 'not json',
                     '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_order","arguments":{"order_id":"PW-1001"}}}']
            p = subprocess.run([sys.executable, os.path.join(HERE, "order_desk_server.py"), "--data", data],
                               input="\n".join(lines) + "\n", capture_output=True, text=True, timeout=20)
            self.assertEqual(p.returncode, 0)
            out = [json.loads(l) for l in p.stdout.splitlines()]   # every stdout line must be JSON
            self.assertEqual([m.get("id") for m in out], [1, None, 2])
            self.assertEqual(out[1]["error"]["code"], -32700)
            self.assertEqual(out[2]["result"]["structuredContent"]["status"], "shipped")
            self.assertIn("[order-desk", p.stderr)
        finally:
            shutil.rmtree(work)


if __name__ == "__main__":
    unittest.main()

#!/usr/bin/env python3
"""Order Desk - a small Model Context Protocol (MCP) server.

It lets an AI assistant work an order desk for one shop: look up products, check stock,
read an order and place a new order. Python standard library only, no packages to install.

Transport: stdio. One JSON-RPC 2.0 message per line on stdin, one per line on stdout.
Nothing but protocol messages is ever written to stdout; the audit log goes to stderr.

Run:   python3 order_desk_server.py --data shop_data.json
"""
import argparse
import datetime
import json
import os
import sys
import tempfile

PROTOCOL_VERSIONS = ("2025-06-18", "2025-03-26", "2024-11-05")
SERVER_INFO = {"name": "order-desk", "title": "Order Desk", "version": "1.0.0"}
MAX_LINES = 10          # order lines in one order
MAX_QUANTITY = 20       # units of one product in one order: a business rule, not a schema rule

# JSON-RPC error codes
PARSE_ERROR, INVALID_REQUEST, METHOD_NOT_FOUND, INVALID_PARAMS, INTERNAL_ERROR = -32700, -32600, -32601, -32602, -32603


class ToolError(Exception):
    """A problem the assistant can read and act on (returned as a tool result with isError=true)."""


class RpcError(Exception):
    """A protocol-level problem (returned as a JSON-RPC error object)."""

    def __init__(self, code, message, data=None):
        super().__init__(message)
        self.code, self.message, self.data = code, message, data


# --------------------------------------------------------------------------- tools: what the assistant is told

SKU = {"type": "string", "pattern": "SKU", "description": "Product code, for example TEA-EG-100"}

TOOLS = [
    {
        "name": "find_products",
        "title": "Find products",
        "description": "Search the shop catalogue by words in the product name or category. "
                       "Returns the product code (sku), name, price and whether it is in stock.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "minLength": 2, "maxLength": 60,
                          "description": "Words to look for, for example 'earl grey' or 'teaware'"},
                "in_stock_only": {"type": "boolean", "description": "Leave out products with no stock (default false)"},
            },
            "required": ["query"],
            "additionalProperties": False,
        },
        "annotations": {"readOnlyHint": True},
    },
    {
        "name": "check_stock",
        "title": "Check stock",
        "description": "Say whether a quantity of one product can be supplied right now.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "sku": SKU,
                "quantity": {"type": "integer", "minimum": 1, "maximum": 1000, "description": "Units wanted"},
            },
            "required": ["sku", "quantity"],
            "additionalProperties": False,
        },
        "annotations": {"readOnlyHint": True},
    },
    {
        "name": "get_order",
        "title": "Get an order",
        "description": "Read one order by its number: status, lines and total.",
        "inputSchema": {
            "type": "object",
            "properties": {"order_id": {"type": "string", "pattern": "ORDER", "description": "Order number, for example PW-1002"}},
            "required": ["order_id"],
            "additionalProperties": False,
        },
        "annotations": {"readOnlyHint": True},
    },
    {
        "name": "place_order",
        "title": "Place an order",
        "description": "Create a new order and reserve the stock. This changes data. Send the same "
                       "idempotency_key again and you get the first order back instead of a second one.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "customer": {"type": "string", "minLength": 2, "maxLength": 80, "description": "Customer name"},
                "lines": {
                    "type": "array", "minItems": 1, "maxItems": MAX_LINES,
                    "items": {
                        "type": "object",
                        "properties": {"sku": SKU, "quantity": {"type": "integer", "minimum": 1, "maximum": 1000}},
                        "required": ["sku", "quantity"],
                        "additionalProperties": False,
                    },
                },
                "idempotency_key": {"type": "string", "minLength": 8, "maxLength": 64,
                                    "description": "Any unique text for this order attempt; makes a retry safe"},
                "note": {"type": "string", "maxLength": 200},
            },
            "required": ["customer", "lines", "idempotency_key"],
            "additionalProperties": False,
        },
        "annotations": {"readOnlyHint": False, "destructiveHint": False, "idempotentHint": True},
    },
]

PATTERNS = {
    "SKU": lambda s: len(s) == 10 and s[3] == "-" and s[6] == "-" and s.replace("-", "").isalnum() and s == s.upper(),
    "ORDER": lambda s: s.startswith("PW-") and s[3:].isdigit() and 1 <= len(s[3:]) <= 8,
}
PATTERN_TEXT = {"SKU": "^[A-Z0-9]{3}-[A-Z0-9]{2}-[A-Z0-9]{3}$", "ORDER": "^PW-[0-9]{1,8}$"}


def public_tools():
    """The tool list as sent to the client: the pattern shorthands become real regular expressions."""
    def swap(node):
        if isinstance(node, dict):
            return {k: (PATTERN_TEXT[v] if k == "pattern" else swap(v)) for k, v in node.items()}
        if isinstance(node, list):
            return [swap(v) for v in node]
        return node
    return swap(TOOLS)


# --------------------------------------------------------------------------- checking arguments against the schema

def check(value, schema, path="arguments"):
    """Return a list of plain-language problems; empty means the value fits the schema."""
    kind = schema.get("type")
    if kind == "object":
        if not isinstance(value, dict):
            return ["%s must be an object" % path]
        problems = []
        for name in schema.get("required", []):
            if name not in value:
                problems.append("%s.%s is required" % (path, name))
        for name, item in value.items():
            if name not in schema.get("properties", {}):
                if schema.get("additionalProperties") is False:
                    problems.append("%s.%s is not a known field" % (path, name))
                continue
            problems += check(item, schema["properties"][name], "%s.%s" % (path, name))
        return problems
    if kind == "array":
        if not isinstance(value, list):
            return ["%s must be a list" % path]
        if len(value) < schema.get("minItems", 0):
            return ["%s needs at least %d item(s)" % (path, schema["minItems"])]
        if len(value) > schema.get("maxItems", len(value)):
            return ["%s takes at most %d items" % (path, schema["maxItems"])]
        problems = []
        for i, item in enumerate(value):
            problems += check(item, schema["items"], "%s[%d]" % (path, i))
        return problems
    if kind == "string":
        if not isinstance(value, str):
            return ["%s must be text" % path]
        if len(value.strip()) < schema.get("minLength", 0):
            return ["%s needs at least %d characters" % (path, schema["minLength"])]
        if len(value) > schema.get("maxLength", len(value)):
            return ["%s takes at most %d characters" % (path, schema["maxLength"])]
        if "pattern" in schema and not PATTERNS[schema["pattern"]](value):
            return ["%s does not look right (expected %s)" % (path, PATTERN_TEXT[schema["pattern"]])]
        return []
    if kind == "integer":
        if isinstance(value, bool) or not isinstance(value, int):
            return ["%s must be a whole number" % path]
        if value < schema.get("minimum", value):
            return ["%s must be %d or more" % (path, schema["minimum"])]
        if value > schema.get("maximum", value):
            return ["%s must be %d or less" % (path, schema["maximum"])]
        return []
    if kind == "boolean":
        return [] if isinstance(value, bool) else ["%s must be true or false" % path]
    return []


# --------------------------------------------------------------------------- the shop's data

class Desk:
    def __init__(self, path):
        self.path = path
        with open(path, encoding="utf-8") as f:
            self.data = json.load(f)

    def save(self):
        """Write to a temporary file and swap it in, so a crash never leaves half a file."""
        folder = os.path.dirname(os.path.abspath(self.path))
        fd, tmp = tempfile.mkstemp(dir=folder, prefix=".order_desk_", suffix=".tmp")
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(self.data, f, indent=2)
            f.write("\n")
        os.replace(tmp, self.path)

    def product(self, sku):
        for p in self.data["products"]:
            if p["sku"] == sku:
                return p
        raise ToolError("No product has the code %s. Use find_products to look it up." % sku)

    # ---- tools

    def find_products(self, query, in_stock_only=False):
        words = query.lower().split()
        found = []
        for p in self.data["products"]:
            text = (p["name"] + " " + p["category"] + " " + p["sku"]).lower()
            if all(w in text for w in words) and (p["stock"] > 0 or not in_stock_only):
                found.append({"sku": p["sku"], "name": p["name"], "category": p["category"],
                              "price_cents": p["price_cents"], "in_stock": p["stock"] > 0})
        return {"query": query, "count": len(found), "currency": self.data["currency"], "products": found}

    def check_stock(self, sku, quantity):
        p = self.product(sku)
        return {"sku": sku, "name": p["name"], "wanted": quantity, "available": p["stock"],
                "can_supply": p["stock"] >= quantity}

    def get_order(self, order_id):
        for o in self.data["orders"]:
            if o["order_id"] == order_id:
                return dict(o, currency=self.data["currency"])
        raise ToolError("There is no order %s." % order_id)

    def place_order(self, customer, lines, idempotency_key, note=""):
        seen = self.data["idempotency"].get(idempotency_key)
        if seen:
            return dict(self.get_order(seen), replayed=True)
        wanted = {}
        for line in lines:
            wanted[line["sku"]] = wanted.get(line["sku"], 0) + line["quantity"]
        problems = []
        for sku, quantity in wanted.items():
            p = self.product(sku)
            if quantity > MAX_QUANTITY:
                problems.append("%s: at most %d units of one product per order (asked for %d)" % (sku, MAX_QUANTITY, quantity))
            elif p["stock"] < quantity:
                problems.append("%s: only %d in stock (asked for %d)" % (sku, p["stock"], quantity))
        if problems:
            raise ToolError("Order not placed, nothing was changed. " + "; ".join(problems))
        order_lines, total = [], 0
        for sku, quantity in wanted.items():
            p = self.product(sku)
            p["stock"] -= quantity
            line_total = p["price_cents"] * quantity
            total += line_total
            order_lines.append({"sku": sku, "quantity": quantity, "unit_price_cents": p["price_cents"],
                                "line_total_cents": line_total})
        number = self.data["next_order_number"]
        self.data["next_order_number"] = number + 1
        order = {"order_id": "PW-%d" % number, "status": "received", "customer": customer.strip(),
                 "created": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                 "lines": order_lines, "total_cents": total, "note": note}
        self.data["orders"].append(order)
        self.data["idempotency"][idempotency_key] = order["order_id"]
        self.save()
        return dict(order, currency=self.data["currency"], replayed=False)


# --------------------------------------------------------------------------- the protocol

class Server:
    def __init__(self, desk, log=sys.stderr):
        self.desk, self.log, self.ready = desk, log, False

    def audit(self, text):
        stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%H:%M:%S")
        print("[order-desk %s] %s" % (stamp, text), file=self.log, flush=True)

    def handle_line(self, line):
        """Take one line of input, return one line of output (or None when no answer is due)."""
        try:
            message = json.loads(line)
        except ValueError:
            return self.error(None, PARSE_ERROR, "Parse error: the line is not valid JSON")
        if not isinstance(message, dict) or message.get("jsonrpc") != "2.0" or not isinstance(message.get("method"), str):
            return self.error(message.get("id") if isinstance(message, dict) else None,
                              INVALID_REQUEST, "Invalid request: expected a JSON-RPC 2.0 message with a method")
        is_notification = "id" not in message
        try:
            result = self.dispatch(message["method"], message.get("params") or {}, is_notification)
        except RpcError as e:
            return None if is_notification else self.error(message["id"], e.code, e.message, e.data)
        except Exception as e:  # never let one bad call take the server down
            self.audit("internal error in %s: %r" % (message["method"], e))
            return None if is_notification else self.error(message["id"], INTERNAL_ERROR, "Internal error")
        if is_notification:
            return None
        return json.dumps({"jsonrpc": "2.0", "id": message["id"], "result": result}, separators=(",", ":"))

    @staticmethod
    def error(msg_id, code, message, data=None):
        err = {"code": code, "message": message}
        if data is not None:
            err["data"] = data
        return json.dumps({"jsonrpc": "2.0", "id": msg_id, "error": err}, separators=(",", ":"))

    def dispatch(self, method, params, is_notification):
        if method == "initialize":
            asked = params.get("protocolVersion")
            version = asked if asked in PROTOCOL_VERSIONS else PROTOCOL_VERSIONS[0]
            self.audit("initialize from %s, protocol %s" % ((params.get("clientInfo") or {}).get("name", "?"), version))
            return {"protocolVersion": version, "capabilities": {"tools": {"listChanged": False}},
                    "serverInfo": SERVER_INFO,
                    "instructions": "Order desk for one shop. Look a product up before you order it, and ask the "
                                    "person to confirm before you call place_order."}
        if method == "notifications/initialized":
            self.ready = True
            return None
        if method.startswith("notifications/"):
            return None
        if method == "ping":
            return {}
        if method == "tools/list":
            return {"tools": public_tools()}
        if method == "tools/call":
            return self.call_tool(params)
        raise RpcError(METHOD_NOT_FOUND, "Method not found: %s" % method)

    def call_tool(self, params):
        name, arguments = params.get("name"), params.get("arguments") or {}
        tool = next((t for t in TOOLS if t["name"] == name), None)
        if tool is None:
            raise RpcError(INVALID_PARAMS, "Unknown tool: %s" % name)
        try:
            problems = check(arguments, tool["inputSchema"])
            if problems:
                raise ToolError("The arguments do not fit this tool: " + "; ".join(problems))
            result = getattr(self.desk, name)(**arguments)
        except ToolError as e:
            self.audit("%s refused: %s" % (name, e))
            return {"content": [{"type": "text", "text": str(e)}], "isError": True}
        self.audit("%s ok" % name)
        return {"content": [{"type": "text", "text": json.dumps(result)}], "structuredContent": result, "isError": False}

    def serve(self, stdin=sys.stdin, stdout=sys.stdout):
        for line in stdin:
            if not line.strip():
                continue
            answer = self.handle_line(line)
            if answer is not None:
                stdout.write(answer + "\n")
                stdout.flush()


def main():
    parser = argparse.ArgumentParser(description="Order Desk MCP server (stdio)")
    parser.add_argument("--data", required=True, help="path of the shop's JSON data file")
    args = parser.parse_args()
    Server(Desk(args.data)).serve()


if __name__ == "__main__":
    main()

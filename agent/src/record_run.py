#!/usr/bin/env python3
"""Scripted MCP client: starts order_desk_server.py as a child process, talks to it over stdio,
and records every line that crosses the pipe. No language model takes part: the calls are scripted,
in the order an assistant would make them.

    python3 record_run.py              print the run
    python3 record_run.py --publish    also write ../run.js, ../transcript.txt and the .txt source copies

The server works on a temporary COPY of shop_data.json, so every run starts from the same data.
"""
import datetime
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
SERVER = os.path.join(HERE, "order_desk_server.py")

# (label, what the step shows, the message; a str is sent raw, a dict as JSON)
STEPS = [
    ("Handshake", "The client says who it is and which protocol version it speaks; the server answers with its own.",
     {"jsonrpc": "2.0", "id": 1, "method": "initialize",
      "params": {"protocolVersion": "2025-06-18", "capabilities": {},
                 "clientInfo": {"name": "scripted-test-client", "version": "1.0.0"}}}),
    ("Ready", "A notification: it has no id, so the server sends nothing back.",
     {"jsonrpc": "2.0", "method": "notifications/initialized"}),
    ("List the tools", "This answer is what an assistant reads to learn what it may do, and with which arguments.",
     {"jsonrpc": "2.0", "id": 2, "method": "tools/list"}),
    ("Find a product", "A customer asks for Earl Grey. Two sizes come back.",
     {"jsonrpc": "2.0", "id": 3, "method": "tools/call",
      "params": {"name": "find_products", "arguments": {"query": "earl grey"}}}),
    ("Check stock", "Can the shop supply two of the 100 g size?",
     {"jsonrpc": "2.0", "id": 4, "method": "tools/call",
      "params": {"name": "check_stock", "arguments": {"sku": "TEA-EG-100", "quantity": 2}}}),
    ("Place the order", "The one tool that changes data. Stock is reserved and the order gets a number.",
     {"jsonrpc": "2.0", "id": 5, "method": "tools/call",
      "params": {"name": "place_order", "arguments": {
          "customer": "Sample Customer C",
          "lines": [{"sku": "TEA-EG-100", "quantity": 2}, {"sku": "TIN-ST-001", "quantity": 1}],
          "idempotency_key": "demo-run-order-0001", "note": "leave with the neighbour"}}}),
    ("Retry the same order", "The same call again, as after a timeout. Same key, so the first order comes back "
                             "(replayed: true) and no second order is made.",
     {"jsonrpc": "2.0", "id": 6, "method": "tools/call",
      "params": {"name": "place_order", "arguments": {
          "customer": "Sample Customer C",
          "lines": [{"sku": "TEA-EG-100", "quantity": 2}, {"sku": "TIN-ST-001", "quantity": 1}],
          "idempotency_key": "demo-run-order-0001", "note": "leave with the neighbour"}}}),
    ("Read the order back", "Proof that the order is stored.",
     {"jsonrpc": "2.0", "id": 7, "method": "tools/call",
      "params": {"name": "get_order", "arguments": {"order_id": "PW-1003"}}}),
    ("Stock went down", "42 before the order, 40 after: the retry did not take stock twice.",
     {"jsonrpc": "2.0", "id": 8, "method": "tools/call",
      "params": {"name": "check_stock", "arguments": {"sku": "TEA-EG-100", "quantity": 1}}}),
    ("Error: not enough stock", "Five teapots, three on the shelf. The tool refuses in plain words (isError: true), "
                                "so an assistant can tell the customer and offer three.",
     {"jsonrpc": "2.0", "id": 9, "method": "tools/call",
      "params": {"name": "place_order", "arguments": {
          "customer": "Sample Customer D", "lines": [{"sku": "POT-GL-600", "quantity": 5}],
          "idempotency_key": "demo-run-order-0002"}}}),
    ("Error: wrong arguments", "Quantity as text and an unknown field. Rejected before any code touches the data.",
     {"jsonrpc": "2.0", "id": 10, "method": "tools/call",
      "params": {"name": "check_stock", "arguments": {"sku": "TEA-EG-100", "quantity": "two", "warehouse": "north"}}}),
    ("Error: no such order", "A valid-looking number that does not exist.",
     {"jsonrpc": "2.0", "id": 11, "method": "tools/call",
      "params": {"name": "get_order", "arguments": {"order_id": "PW-9999"}}}),
    ("Error: unknown tool", "A tool that was never offered. This is a protocol error (code -32602), not a tool result.",
     {"jsonrpc": "2.0", "id": 12, "method": "tools/call",
      "params": {"name": "delete_all_orders", "arguments": {}}}),
    ("Error: unknown method", "A method this server does not have (code -32601).",
     {"jsonrpc": "2.0", "id": 13, "method": "resources/list"}),
    ("Error: broken JSON", "A damaged line. The server answers with a parse error (code -32700) and keeps running.",
     '{"jsonrpc": "2.0", "id": 14, "method": "tools/call", "params": {'),
    ("Still alive", "A ping after the three protocol errors: the server is still answering.",
     {"jsonrpc": "2.0", "id": 15, "method": "ping"}),
]


def kind_of(response):
    if response is None:
        return "none"
    if "error" in response:
        return "protocol-error"
    if isinstance(response.get("result"), dict) and response["result"].get("isError"):
        return "tool-error"
    return "ok"


def run():
    work = tempfile.mkdtemp(prefix="order_desk_run_")
    data = os.path.join(work, "shop_data.json")
    shutil.copy(os.path.join(HERE, "shop_data.json"), data)
    errlog = open(os.path.join(work, "stderr.log"), "w+", encoding="utf-8")
    proc = subprocess.Popen([sys.executable, SERVER, "--data", data], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                            stderr=errlog, text=True, encoding="utf-8", bufsize=1)
    steps = []
    try:
        for label, why, message in STEPS:
            sent = message if isinstance(message, str) else json.dumps(message, separators=(",", ":"))
            expects_answer = isinstance(message, str) or "id" in message
            start = time.perf_counter()
            proc.stdin.write(sent + "\n")
            proc.stdin.flush()
            received, response = None, None
            if expects_answer:
                received = proc.stdout.readline().rstrip("\n")
                response = json.loads(received)
            ms = (time.perf_counter() - start) * 1000
            steps.append({"label": label, "why": why, "sent": sent, "received": received,
                          "kind": kind_of(response), "ms": round(ms, 2) if expects_answer else None})
        proc.stdin.close()
        code = proc.wait(timeout=10)
    finally:
        if proc.poll() is None:
            proc.kill()
    errlog.seek(0)
    audit = [l.rstrip("\n") for l in errlog if l.strip()]
    errlog.close()
    with open(data, encoding="utf-8") as f:
        after = json.load(f)
    shutil.rmtree(work)
    timed = [s["ms"] for s in steps if s["ms"] is not None]
    return {
        "recorded": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "python": platform.python_version(),
        "machine": platform.machine() + " " + platform.system(),
        "server_exit_code": code,
        "counts": {"messages_sent": len(steps), "answers": len(timed),
                   "ok": sum(s["kind"] == "ok" for s in steps),
                   "tool_errors": sum(s["kind"] == "tool-error" for s in steps),
                   "protocol_errors": sum(s["kind"] == "protocol-error" for s in steps)},
        "timing_ms": {"slowest": max(timed), "median": sorted(timed)[len(timed) // 2], "total": round(sum(timed), 2),
                      "how": "wall-clock time from writing the request to reading the answer line, measured by "
                             "record_run.py with time.perf_counter(); local pipe, no network"},
        "data_after": {"orders": [o["order_id"] for o in after["orders"]],
                       "stock_TEA-EG-100": next(p["stock"] for p in after["products"] if p["sku"] == "TEA-EG-100"),
                       "stock_POT-GL-600": next(p["stock"] for p in after["products"] if p["sku"] == "POT-GL-600")},
        "audit_log": audit,
        "steps": steps,
    }


def as_text(rec):
    out = ["Order Desk MCP server - recorded run",
           "Recorded %s with Python %s on %s. Scripted client, no language model took part." % (
               rec["recorded"], rec["python"], rec["machine"]),
           "Every line marked --> was written to the server's stdin, every line marked <-- was read from its stdout.",
           "Nothing is edited; long lines are not wrapped.", ""]
    for i, s in enumerate(rec["steps"], 1):
        out.append("== %d. %s ==" % (i, s["label"]))
        out.append("--> " + s["sent"])
        out.append("<-- " + s["received"] if s["received"] is not None else "    (notification: no answer)")
        if s["ms"] is not None:
            out.append("    %.2f ms, %s" % (s["ms"], s["kind"]))
        out.append("")
    out.append("== Server audit log (stderr) ==")
    out += rec["audit_log"]
    out += ["", "Server exit code: %d" % rec["server_exit_code"], "Counts: " + json.dumps(rec["counts"]),
            "Data after the run: " + json.dumps(rec["data_after"]), ""]
    return "\n".join(out)


def main():
    rec = run()
    text = as_text(rec)
    print(text)
    if "--publish" in sys.argv:
        site = os.path.dirname(HERE)
        tests = subprocess.run([sys.executable, "-m", "unittest", "test_order_desk"], cwd=HERE,
                               capture_output=True, text=True, timeout=120)
        tail = tests.stderr.strip().splitlines()
        ran = next(l for l in tail if l.startswith("Ran "))
        rec["tests"] = {"ran": int(ran.split()[1]), "passed": tests.returncode == 0 and tail[-1] == "OK",
                        "how": "python3 -m unittest test_order_desk, run by record_run.py at publish time"}
        with open(SERVER, encoding="utf-8") as f:
            rec["source"] = {"server_lines": sum(1 for _ in f), "imports": "Python standard library only",
                             "how": "line count of order_desk_server.py, comments and blank lines included"}
        with open(os.path.join(site, "transcript.txt"), "w", encoding="utf-8") as f:
            f.write(text)
        with open(os.path.join(site, "run.js"), "w", encoding="utf-8") as f:
            f.write("/* Generated by src/record_run.py --publish. The recorded run, unedited. */\n")
            f.write("window.ORDER_DESK_RUN = " + json.dumps(rec, indent=1).replace("</", "<\\/") + ";\n")
        for name in ("order_desk_server.py", "record_run.py", "test_order_desk.py", "shop_data.json"):
            shutil.copy(os.path.join(HERE, name), os.path.join(HERE, name + ".txt"))
        print("published: transcript.txt, run.js, src/*.txt", file=sys.stderr)


if __name__ == "__main__":
    main()

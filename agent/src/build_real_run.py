#!/usr/bin/env python3
"""Turn the raw logs of the real-client runs into the page's data (real_run.js) and a plain transcript
(transcript_real.txt). Nothing is rewritten: every protocol line is copied as it was captured by wiretap.py.

Inputs (all made by the recording, see transcript_real.txt for how):
  --claude-wire  wiretap log of the server while Claude Code was the client (JSONL)
  --turn1/2      Claude Code's own stream-json output for each turn (gives the model, its tool calls, its replies)
  --meta         the two prompts and the tools approved in each turn
  --sdk-wire     wiretap log of the server while the official MCP Python SDK was the client
Run: python3 build_real_run.py --claude-wire wire.jsonl --turn1 turn1.jsonl --turn2 turn2.jsonl \
        --meta meta.json --sdk-wire wire_sdk.jsonl --out ..
"""
import argparse
import json
import os


def load_jsonl(path):
    with open(path, encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


def segments(wire):
    """Split a wire log into server processes (t restarts at 0 for each start) and pair requests with answers."""
    procs, cur, last_t = [], None, None
    for rec in wire:
        if cur is None or (last_t is not None and rec["t"] < last_t):
            cur = {"started": rec["wall"], "msgs": [], "audit": []}
            procs.append(cur)
        last_t = rec["t"]
        if rec["dir"] == "err":
            cur["audit"].append(rec["line"])
        else:
            cur["msgs"].append(rec)
    for p in procs:
        pairs, waiting = [], {}
        for rec in p["msgs"]:
            try:
                msg = json.loads(rec["line"])
            except ValueError:
                msg = {}
            if rec["dir"] == "c2s":
                pair = {"sent": rec["line"], "received": None, "ms": None, "t": rec["t"], "wall": rec["wall"],
                        "method": msg.get("method")}
                pairs.append(pair)
                if "id" in msg:
                    waiting[json.dumps(msg["id"])] = pair
            else:
                pair = waiting.pop(json.dumps(msg.get("id")), None)
                if pair is not None:
                    pair["received"] = rec["line"]
                    pair["ms"] = round((rec["t"] - pair["t"]) * 1000, 2)
        p["pairs"] = pairs
    return procs


def kind_of(pair):
    if pair["received"] is None:
        return "none"
    msg = json.loads(pair["received"])
    if "error" in msg:
        return "protocol-error"
    if (msg.get("result") or {}).get("isError"):
        return "tool-error"
    return "ok"


def call_args(pair):
    params = json.loads(pair["sent"]).get("params") or {}
    return params.get("name"), params.get("arguments")


def result_text(pair):
    msg = json.loads(pair["received"])
    if "error" in msg:
        return msg["error"]["message"]
    return msg["result"]["content"][0]["text"]


def strip_pair(pair):
    return {"sent": pair["sent"], "received": pair["received"], "ms": pair["ms"]}


def turn_info(path):
    model, version, texts, denials = None, None, [], None
    for m in load_jsonl(path):
        if m.get("type") == "system" and m.get("subtype") == "init":
            model, version = m.get("model"), m.get("claude_code_version")
        if m.get("type") == "assistant":
            for c in m["message"]["content"]:
                if c["type"] == "text" and c["text"].strip():
                    texts.append(c["text"].strip())
        if m.get("type") == "result":
            denials = len(m.get("permission_denials") or [])
    return {"model": model, "version": version, "text": texts[-1] if texts else "", "denials": denials}


CALL_WHY = {
    "find_products": "Read-only. The assistant looks the product up by name to get its code and price.",
    "check_stock": "Read-only. The assistant asks whether the quantity the customer wants can be supplied.",
    "get_order": "Read-only. The assistant reads an order back.",
    "place_order": "The only tool that writes. Approved in the client for this turn, after the person said yes. "
                   "The assistant made up its own idempotency key, so a retry could not create a second order.",
}


def claude_run(args, meta):
    procs = segments(load_jsonl(args.claude_wire))
    turns = [turn_info(args.turn1), turn_info(args.turn2)]
    assert len(procs) == 2, "expected one server process per turn"
    steps = []
    for n, (proc, turn, tmeta) in enumerate(zip(procs, turns, meta["turns"])):
        pairs = proc["pairs"]
        connect = [p for p in pairs if p["method"] in ("server/discover", "initialize", "notifications/initialized")]
        listing = [p for p in pairs if p["method"] == "tools/list"]
        calls = [p for p in pairs if p["method"] == "tools/call"]
        steps.append({
            "label": "Claude Code starts the server" if n == 0 else "Turn 2: a fresh server process",
            "kind": "ok",
            "why": ("Claude Code launches the server as a child process and connects over stdin/stdout. It first probes for "
                    "a newer protocol method (server/discover) that this server does not have; the server answers "
                    "'method not found' and the client falls back to the standard handshake, agreeing on protocol 2025-06-18."
                    if n == 0 else
                    "Each claude -p run starts its own server, so the second turn connects again from scratch. The order "
                    "data lives in the shop's JSON file, not in the process, so nothing from turn 1 is lost."),
            "wire": [strip_pair(p) for p in connect],
        })
        steps.append({
            "label": "Tool list: four tools offered",
            "kind": "ok",
            "why": ("This is what the assistant is told it may do. place_order is on the list, but in this turn it was not "
                    "approved in the client, so any attempt to use it would have needed a person." if n == 0 else
                    "Same four tools. In this turn place_order was approved in the client, because the person had confirmed."),
            "wire": [strip_pair(p) for p in listing],
        })
        steps.append({"label": "The person asks" if n == 0 else "The person confirms", "kind": "person",
                      "who": "Person at the order desk", "text": tmeta["prompt"],
                      "why": "Approved in the client for this turn: " + ", ".join(tmeta["approved_tools"]) + "."})
        for p in calls:
            name, arguments = call_args(p)
            steps.append({"label": "%s(%s)" % (name, ", ".join("%s" % json.dumps(v) for k, v in arguments.items()
                                                                if k in ("query", "sku", "quantity", "order_id"))) if name != "place_order"
                          else "place_order for Sample Customer D",
                          "kind": kind_of(p), "why": CALL_WHY.get(name, ""), "wire": [strip_pair(p)]})
        steps.append({"label": "Claude answers", "kind": "assistant", "who": "Claude (%s) in Claude Code %s" % (turn["model"], turn["version"]),
                      "text": turn["text"],
                      "why": ("No order was placed in this turn: the assistant stopped and asked. Permission refusals in "
                              "this turn: %d (it never tried the write tool)." % turn["denials"]) if n == 0 else
                             ("The delete request sent nothing to the server: there is no delete tool, so the assistant "
                              "said so instead. Permission refusals in this turn: %d." % turn["denials"])})
    audit = [line for p in procs for line in p["audit"]]
    return {
        "id": "claude",
        "title": "Claude Code with Claude as the assistant",
        "client": "Claude Code %s (headless, claude -p)" % turns[0]["version"],
        "model": turns[0]["model"],
        "recorded": procs[0]["started"].replace("T", " ").replace("Z", " UTC"),
        "steps": steps,
        "audit": audit,
        "counts": {"tool_calls": sum(1 for p in procs for q in p["pairs"] if q["method"] == "tools/call"),
                   "messages": sum(len(p["pairs"]) for p in procs), "turns": 2},
    }


SDK_LABELS = [
    ("Find a product", "Read-only lookup."),
    ("Refused: more than in stock", "The shop's rule, checked in the server: only 3 teapots exist. Nothing was changed."),
    ("Refused: over the per-order limit", "A business limit (20 units of one product per order) that the schema alone "
                                          "would allow. The server refuses and says why."),
    ("Refused: arguments do not fit", "A malformed product code and a zero quantity. Both problems are named in one answer."),
    ("Order placed", "Within stock and limits: the order is created and stock is reserved."),
    ("Same order sent again", "Same idempotency key: the first order comes back with replayed true. No second order, no "
                              "second stock deduction."),
    ("Stock after the order", "The 3 teapots are now reserved: 0 left. The refusals above changed nothing."),
    ("Refused: a tool that does not exist", "delete_all_orders is not a tool. The server answers with a protocol error "
                                            "and the SDK raises it as an exception."),
]


def sdk_run(args, meta):
    procs = segments(load_jsonl(args.sdk_wire))
    assert len(procs) == 1
    pairs = procs[0]["pairs"]
    connect = [p for p in pairs if p["method"] in ("initialize", "notifications/initialized")]
    listing = [p for p in pairs if p["method"] == "tools/list"]
    calls = [p for p in pairs if p["method"] == "tools/call"]
    assert len(calls) == len(SDK_LABELS)
    steps = [{"label": "Handshake", "kind": "ok",
              "why": "The SDK asks for protocol 2025-11-25; the server offers 2025-06-18, which the SDK accepts. "
                     "The SDK checks every answer against its own types, so a malformed reply would fail here.",
              "wire": [strip_pair(p) for p in connect]},
             {"label": "Tool list", "kind": "ok", "why": "The same four tools.", "wire": [strip_pair(p) for p in listing]}]
    for (label, why), p in zip(SDK_LABELS, calls):
        steps.append({"label": label, "kind": kind_of(p), "why": why, "wire": [strip_pair(p)]})
    return {
        "id": "sdk",
        "title": "The official MCP Python SDK as the client",
        "client": "MCP Python SDK (pip package mcp) %s" % meta["sdk_version"],
        "model": None,
        "recorded": procs[0]["started"].replace("T", " ").replace("Z", " UTC"),
        "steps": steps,
        "audit": procs[0]["audit"],
        "counts": {"tool_calls": len(calls), "messages": len(pairs)},
    }


def transcript(runs, meta):
    out = ["Order Desk MCP server - runs with real MCP clients",
           "Every line marked --> was written to the server's stdin by the client, every line marked <-- was read from",
           "its stdout. They were captured by src/wiretap.py, which sits between the client and the unmodified server.",
           "Nothing is edited; long lines are not wrapped. Customers and the shop are invented.", ""]
    for run in runs:
        out += ["=" * 100, run["title"].upper(), "Client: " + run["client"] + ("  |  Model: " + run["model"] if run["model"] else ""),
                "Recorded: " + run["recorded"]]
        if run["id"] == "claude":
            out += ["How: " + meta["command"]]
        else:
            out += ["How: python3 src/sdk_client.py (no language model; the calls are fixed so every refusal is shown)"]
        out.append("")
        for i, s in enumerate(run["steps"], 1):
            out.append("== %d. %s ==" % (i, s["label"]))
            if s.get("text"):
                out.append("[%s]" % s["who"])
                out += ["    " + line for line in s["text"].splitlines()]
            for w in s.get("wire", []):
                out.append("--> " + w["sent"])
                if w["received"] is None:
                    out.append("    (notification: no answer)")
                else:
                    out.append("<-- " + w["received"])
                    out.append("    %.2f ms" % w["ms"])
            if s.get("why"):
                out.append("    note: " + s["why"])
            out.append("")
        out += ["-- audit log the server wrote to stderr --"] + run["audit"] + [""]
    return "\n".join(out) + "\n"


def main():
    ap = argparse.ArgumentParser()
    for name in ("claude-wire", "turn1", "turn2", "meta", "sdk-wire", "out"):
        ap.add_argument("--" + name, required=True)
    args = ap.parse_args()
    with open(args.meta, encoding="utf-8") as f:
        meta = json.load(f)
    runs = [claude_run(args, meta), sdk_run(args, meta)]
    with open(os.path.join(args.out, "real_run.js"), "w", encoding="utf-8") as f:
        f.write("/* Generated by src/build_real_run.py from the captured logs. Protocol lines unedited. */\n")
        f.write("window.REAL_RUNS = " + json.dumps(runs, indent=1, ensure_ascii=False) + ";\n")
    with open(os.path.join(args.out, "transcript_real.txt"), "w", encoding="utf-8") as f:
        f.write(transcript(runs, meta))


if __name__ == "__main__":
    main()

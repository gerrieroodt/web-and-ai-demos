#!/usr/bin/env python3
"""Wire tap: start the Order Desk server as a child and copy every stdio line both ways, unchanged,
into a JSONL log ({"t": seconds, "dir": "c2s"|"s2c"|"err", "line": ...}). The server is not modified.
usage: wiretap.py LOGFILE -- python3 order_desk_server.py --data shop.json
"""
import json, subprocess, sys, threading, time

log_path = sys.argv[1]
cmd = sys.argv[sys.argv.index('--') + 1:]
t0 = time.time()
lock = threading.Lock()
log = open(log_path, 'a', encoding='utf-8')


def rec(direction, line):
    with lock:
        log.write(json.dumps({'t': round(time.time() - t0, 6), 'wall': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
                              'dir': direction, 'line': line.rstrip('\n')}) + '\n')
        log.flush()


proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, bufsize=1)


def pump_out():
    for line in proc.stdout:
        rec('s2c', line)
        sys.stdout.write(line)
        sys.stdout.flush()


def pump_err():
    for line in proc.stderr:
        rec('err', line)


threading.Thread(target=pump_out, daemon=True).start()
threading.Thread(target=pump_err, daemon=True).start()
for line in sys.stdin:
    rec('c2s', line)
    proc.stdin.write(line)
    proc.stdin.flush()
proc.stdin.close()
proc.wait()
time.sleep(0.2)

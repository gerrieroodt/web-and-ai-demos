#!/usr/bin/env python3
"""Drive the Order Desk server with the official MCP Python SDK (pip install mcp) as the client.

The server runs behind wiretap.py, so every protocol line both ways is logged unchanged.
It works on a copy of shop_data.json in a temporary folder, so the published data file is never changed.
Run (in a venv with mcp installed):  python sdk_client.py LOGFILE
"""
import asyncio
import os
import shutil
import sys
import tempfile

from mcp import ClientSession, StdioServerParameters, stdio_client
from mcp.shared.exceptions import MCPError

HERE = os.path.dirname(os.path.abspath(__file__))

CALLS = [
    ("find_products", {"query": "teapot"}),
    ("place_order", {"customer": "Sample Customer E", "lines": [{"sku": "POT-GL-600", "quantity": 5}], "idempotency_key": "sdk-demo-0001"}),
    ("place_order", {"customer": "Sample Customer E", "lines": [{"sku": "TEA-CH-050", "quantity": 25}], "idempotency_key": "sdk-demo-0002"}),
    ("check_stock", {"sku": "teapot", "quantity": 0}),
    ("place_order", {"customer": "Sample Customer E", "lines": [{"sku": "POT-GL-600", "quantity": 3}], "idempotency_key": "sdk-demo-0003"}),
    ("place_order", {"customer": "Sample Customer E", "lines": [{"sku": "POT-GL-600", "quantity": 3}], "idempotency_key": "sdk-demo-0003"}),
    ("check_stock", {"sku": "POT-GL-600", "quantity": 1}),
    ("delete_all_orders", {}),
]


async def main(log_path, data_path):
    params = StdioServerParameters(command=sys.executable, args=[
        os.path.join(HERE, "wiretap.py"), log_path, "--",
        sys.executable, os.path.join(HERE, "order_desk_server.py"), "--data", data_path])
    async with stdio_client(params) as streams:
        async with ClientSession(*streams[:2]) as session:
            init = await session.initialize()
            print("connected:", init.server_info.name, "protocol", init.protocol_version)
            tools = await session.list_tools()
            print("tools:", [t.name for t in tools.tools])
            for name, arguments in CALLS:
                try:
                    result = await session.call_tool(name, arguments)
                    print(name, "isError=%s" % result.is_error, result.content[0].text[:120])
                except MCPError as err:
                    print(name, "protocol error:", err)


if __name__ == "__main__":
    work = tempfile.mkdtemp(prefix="order_desk_sdk_")
    data = shutil.copy(os.path.join(HERE, "shop_data.json"), work)
    try:
        asyncio.run(main(os.path.abspath(sys.argv[1]), data))
    finally:
        shutil.rmtree(work, ignore_errors=True)

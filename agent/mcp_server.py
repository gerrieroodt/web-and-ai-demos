#!/usr/bin/env python3
"""Demo MCP server: stdio JSON-RPC 2.0, Python standard library only.

Serves made-up 'Demo Bike Shop (demo)' bookings kept in memory.
No network, no files outside this module, no credentials, no AI model.
Run: python3 site/agent/mcp_server.py (messages in on stdin, replies out on stdout, one line each).
"""

import json
import sys

PROTOCOL_VERSION = '2024-11-05'

SERVER_INFO = {'name': 'demo-order-agent', 'version': '1.0.0'}

# Made-up demo bookings for the invented 'Demo Bike Shop (demo)', keyed by date.
DEMO_BOOKINGS = {
    '2026-12-07': [
        {'name': 'Ada Demo', 'slot': '09:00'},
        {'name': 'Bo Demo', 'slot': '11:00'},
    ],
}

TOOLS = [
    {
        'name': 'list_bookings',
        'description': 'List the demo bookings for one date at the Demo Bike Shop (demo data).',
        'inputSchema': {
            'type': 'object',
            'properties': {
                'date': {'type': 'string', 'description': 'Day to list, YYYY-MM-DD.'},
            },
            'required': ['date'],
        },
    },
    {
        'name': 'add_booking',
        'description': 'Add a demo booking; the slot is rejected if it is already taken.',
        'inputSchema': {
            'type': 'object',
            'properties': {
                'name': {'type': 'string', 'description': 'Name of the person booking.'},
                'date': {'type': 'string', 'description': 'Day to book, YYYY-MM-DD.'},
                'slot': {'type': 'string', 'description': 'Time slot to book, HH:MM.'},
            },
            'required': ['name', 'date', 'slot'],
        },
    },
]


def _arguments(arguments, *keys):
    missing = [key for key in keys if key not in arguments]
    if missing:
        raise ValueError('missing arguments: ' + ', '.join(missing))
    return [arguments[key] for key in keys]


def tool_list_bookings(arguments):
    date, = _arguments(arguments, 'date')
    return DEMO_BOOKINGS.get(date, [])


def tool_add_booking(arguments):
    name, date, slot = _arguments(arguments, 'name', 'date', 'slot')
    day = DEMO_BOOKINGS.setdefault(date, [])
    for taken in day:
        if taken['slot'] == slot:
            raise ValueError('slot %s on %s is already taken' % (slot, date))
    day.append({'name': name, 'slot': slot})
    return {
        'booked': True,
        'name': name,
        'date': date,
        'slot': slot,
        'shop': 'Demo Bike Shop (demo)',
    }


TOOL_FUNCTIONS = {
    'list_bookings': tool_list_bookings,
    'add_booking': tool_add_booking,
}


def call_tool(name, arguments):
    func = TOOL_FUNCTIONS.get(name)
    if func is None:
        raise ValueError('unknown tool: %s' % name)
    return func(arguments)


def handle(message):
    method = message.get('method')
    msg_id = message.get('id')
    if method == 'initialize':
        return {'jsonrpc': '2.0', 'id': msg_id, 'result': {
            'protocolVersion': PROTOCOL_VERSION,
            'capabilities': {'tools': {}},
            'serverInfo': SERVER_INFO,
        }}
    if method == 'notifications/initialized':
        return None  # a notification: never reply
    if method == 'tools/list':
        return {'jsonrpc': '2.0', 'id': msg_id, 'result': {'tools': TOOLS}}
    if method == 'tools/call':
        params = message.get('params') or {}
        try:
            output = call_tool(params.get('name'), params.get('arguments') or {})
        except Exception as err:  # tool errors come back as a result with isError true
            return {'jsonrpc': '2.0', 'id': msg_id, 'result': {
                'content': [{'type': 'text', 'text': str(err)}],
                'isError': True,
            }}
        return {'jsonrpc': '2.0', 'id': msg_id, 'result': {
            'content': [{'type': 'text', 'text': json.dumps(output)}],
        }}
    return {'jsonrpc': '2.0', 'id': msg_id,
            'error': {'code': -32601, 'message': 'Method not found: %s' % method}}


def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        reply = handle(json.loads(line))
        if reply is not None:
            sys.stdout.write(json.dumps(reply) + '\n')
            sys.stdout.flush()


if __name__ == '__main__':
    main()
#!/usr/bin/env python3
"""Fails if any file under the given paths contains a known secret. Prints file names only, never the secret.

Checks the admin password (PW_ADMIN_PASSWORD or Playwright's default), the database password from
server/config/config.json, generated test passwords (Pw-<hex>), unredacted Bearer values, and Token headers.

Run it from the repository root. Usage: scan_secrets.py temp-docs/<TICKET ID>-artifacts [more paths...]
"""
import json
import os
import re
import subprocess
import sys
import urllib.parse

REPO = subprocess.run(['git', 'rev-parse', '--show-toplevel'], capture_output=True, text=True).stdout.strip() or os.getcwd()

literals = []
admin = os.environ.get('PW_ADMIN_PASSWORD')
if not admin:
    src = open(os.path.join(REPO, 'e2e-tests/playwright/lib/src/test_config.ts')).read()
    admin = re.search(r"PW_ADMIN_PASSWORD \|\| '([^']*)'", src).group(1)
literals.append(('admin password', admin))
config = json.load(open(os.path.join(REPO, 'server/config/config.json')))['SqlSettings']
db_password = urllib.parse.urlparse(os.environ.get('MM_SQLSETTINGS_DATASOURCE') or config['DataSource']).password
literals.append(('database password', db_password))
patterns = [
    ('generated test password', re.compile(r'Pw-[0-9a-f]{8}')),
    ('unredacted Bearer value', re.compile(r'Bearer (?!\[REDACTED\])[A-Za-z0-9]')),
    ('Token header', re.compile(r'^token: *[a-z0-9]{26}', re.I | re.M)),
]

found = False
for root in sys.argv[1:]:
    files = [root] if os.path.isfile(root) else [os.path.join(d, f) for d, _, fs in os.walk(root) for f in fs]
    for path in files:
        try:
            text = open(path, encoding='utf-8', errors='ignore').read()
        except OSError:
            continue
        for name, value in literals:
            if value and value in text:
                print(f'{path}: contains the {name}')
                found = True
        for name, pattern in patterns:
            if pattern.search(text):
                print(f'{path}: contains a {name}')
                found = True
print('secret scan: FOUND SECRETS' if found else 'secret scan: clean')
sys.exit(1 if found else 0)

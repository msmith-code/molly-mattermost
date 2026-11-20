"""Helpers for a ticket's validation journey script: REST calls, checks, sessions, Postgres reads and websocket events.

Import it from a journey script under temp-docs/:

    sys.path.insert(0, '.cursor/skills/validate')   # or temp-docs/validate; see SKILL.md
    from journey_lib import Journey

    j = Journey('temp-docs/RMFB-1-artifacts/validation-journey.log')
    admin = j.login_admin()
    user, token = j.create_user(admin, 'a')
    status, body, raw, _ = j.curl('PUT', f'/users/{user["id"]}/time_off', token, {...}, label='1. A sets time off')
    j.expect('step 1 status', status, 200)
    sys.exit(j.finish())

Every password, token and the database password are redacted from the log. Nothing secret is ever passed on argv.
"""
import datetime
import json
import os
import re
import subprocess
import urllib.parse
import uuid

REPO = subprocess.run(['git', 'rev-parse', '--show-toplevel'], capture_output=True, text=True).stdout.strip() or os.getcwd()


class Journey:
    def __init__(self, log_path, root=None):
        self.root = root or os.environ.get('MM_SERVICESETTINGS_SITEURL') or 'http://localhost:8065'
        self.base = self.root + '/api/v4'
        self.secrets = []
        self.failures = []
        self.checks = 0
        self.log = open(log_path, 'w')
        self.write(f'# Validation journey, {datetime.datetime.now(datetime.timezone.utc):%Y-%m-%d %H:%M} UTC, {self.base}\n')

    def redact(self, text):
        for s in self.secrets:
            if s:
                text = text.replace(s, '[REDACTED]')
        return text

    def write(self, text):
        self.log.write(self.redact(text))
        self.log.flush()

    def curl(self, method, path, token=None, body=None, label='', raw=None):
        """Returns (status, parsed JSON or text, raw body, lower-cased headers). Logs the call when label is set."""
        cmd = ['curl', '-s', '-i', '-X', method, self.base + path, '-H', 'Content-Type: application/json']
        shown = ['curl', '-s', '-X', method, self.base + path]
        if token:
            cmd += ['-H', f'Authorization: Bearer {token}']
            shown += ['-H', "'Authorization: Bearer [REDACTED]'"]
        data = raw if raw is not None else (json.dumps(body, ensure_ascii=False) if body is not None else None)
        if data is not None:
            cmd += ['--data-binary', data]
            shown += ['-d', "'" + data + "'"]
        # Text mode turns curl's CRLF header lines into LF.
        out = subprocess.run(cmd, capture_output=True, text=True).stdout
        head, _, payload = out.partition('\n\n')
        while head.startswith('HTTP/1.1 100'):
            head, _, payload = payload.partition('\n\n')
        status = int(head.split()[1])
        headers = {k.lower(): v.strip() for k, _, v in (line.partition(': ') for line in head.split('\n')[1:])}
        if label:
            self.write(f'\n### {label}\n$ {" ".join(shown)}\nHTTP {status}\n{payload}\n')
        try:
            parsed = json.loads(payload) if payload else None
        except json.JSONDecodeError:
            parsed = payload
        return status, parsed, payload, headers

    def expect(self, label, actual, expected):
        self.checks += 1
        ok = actual == expected
        self.write(f'=> {"PASS" if ok else "FAIL"}: {label}: expected {expected!r}, got {actual!r}\n')
        if not ok:
            self.failures.append(label)
        return ok

    def login(self, username, password):
        self.secrets.append(password)
        status, _, _, headers = self.curl('POST', '/users/login', body={'login_id': username, 'password': password})
        if status != 200:
            raise RuntimeError(f'login as {username} failed with HTTP {status}')
        self.secrets.append(headers['token'])
        return headers['token']

    def admin_credentials(self):
        """PW_ADMIN_USERNAME / PW_ADMIN_PASSWORD, else Playwright's defaults in test_config.ts. Never printed."""
        username, password = os.environ.get('PW_ADMIN_USERNAME'), os.environ.get('PW_ADMIN_PASSWORD')
        source = 'PW_ADMIN_USERNAME / PW_ADMIN_PASSWORD'
        if not (username and password):
            src = open(os.path.join(REPO, 'e2e-tests/playwright/lib/src/test_config.ts')).read()
            username = username or re.search(r"PW_ADMIN_USERNAME \|\| '([^']*)'", src).group(1)
            password = password or re.search(r"PW_ADMIN_PASSWORD \|\| '([^']*)'", src).group(1)
            source = 'Playwright defaults in test_config.ts (PW_ADMIN_* not set)'
        return username, password, source

    def login_admin(self):
        username, password, source = self.admin_credentials()
        token = self.login(username, password)
        _, me, _, _ = self.curl('GET', '/users/me', token)
        self.write(f'Admin credentials: {source}.\n')
        self.expect('admin is a system admin', 'system_admin' in me['roles'].split(), True)
        return token

    def create_team(self, admin_token, prefix='validate'):
        suffix = uuid.uuid4().hex[:8]
        status, team, _, _ = self.curl('POST', '/teams', admin_token, {'name': f'{prefix}-{suffix}', 'display_name': f'{prefix} {suffix}', 'type': 'O'})
        if status != 201:
            raise RuntimeError(f'creating a team failed with HTTP {status}')
        return team

    def create_user(self, admin_token, name, team=None):
        """Creates a fresh regular user with a generated password and returns (user, session token)."""
        suffix = uuid.uuid4().hex[:8]
        password = 'Pw-' + uuid.uuid4().hex
        self.secrets.append(password)
        status, user, _, _ = self.curl('POST', '/users', admin_token, {'email': f'{name}-{suffix}@example.com', 'username': f'{name}-{suffix}', 'password': password})
        if status != 201:
            raise RuntimeError(f'creating user {name} failed with HTTP {status}')
        if team:
            self.curl('POST', f'/teams/{team["id"]}/members', admin_token, {'team_id': team['id'], 'user_id': user['id']})
        return user, self.login(user['username'], password)

    def _db(self):
        config = json.load(open(os.path.join(REPO, 'server/config/config.json')))['SqlSettings']
        dsn = urllib.parse.urlparse(os.environ.get('MM_SQLSETTINGS_DATASOURCE') or config['DataSource'])
        self.secrets.append(dsn.password)
        return dsn.username, dsn.path.lstrip('/'), dsn.password

    def sql(self, query, label):
        """Runs a read-only query in the mattermost-postgres container. Returns rows as lists of strings."""
        user, db, password = self._db()
        out = subprocess.run(['docker', 'exec', '-e', 'PGPASSWORD', 'mattermost-postgres', 'psql', '-U', user, '-d', db,
                              '-At', '-F', '\t', '-c', query], capture_output=True, text=True,
                             env={**os.environ, 'PGPASSWORD': password})
        if out.returncode != 0:
            raise RuntimeError(f'psql failed: {self.redact(out.stderr)}')
        rows = [line.split('\t') for line in out.stdout.splitlines()]
        self.write(f'\n### DB: {label}\n$ psql -c "{query}"\n' + '\n'.join('\t'.join(r) for r in rows) + '\n')
        return rows

    def listen(self, name, token):
        return Listener(self, name, token)

    def finish(self):
        passed = self.checks - len(self.failures)
        result = f'{passed}/{self.checks} checks passed' + (f'; FAILED: {", ".join(self.failures)}' if self.failures else '')
        self.write(f'\n# Result: {result}\n')
        self.log.close()
        print(result)
        return 1 if self.failures else 0


class Listener:
    """A websocket session that records every event. Call events() after the steps to read them in order."""

    def __init__(self, journey, name, token):
        self.name = name
        url = journey.root.replace('http', 'ws', 1) + '/api/v4/websocket'
        self.proc = subprocess.Popen(['node', os.path.join(os.path.dirname(__file__), 'ws_listen.mjs'), url],
                                     stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                                     env={**os.environ, 'WS_TOKEN': token})
        while True:
            line = self.proc.stdout.readline()
            if not line:
                raise RuntimeError(f'{name} websocket closed: {journey.redact(self.proc.stderr.read())}')
            msg = json.loads(line)
            if msg.get('seq_reply') == 1:
                if msg.get('status') != 'OK':
                    raise RuntimeError(f'{name} websocket authentication failed')
                break
        journey.write(f'{name} websocket connected and authenticated.\n')

    def events(self, event_type=None):
        self.proc.terminate()
        out, _ = self.proc.communicate(timeout=10)
        events = [json.loads(line) for line in out.splitlines() if line]
        return [e for e in events if event_type is None or e.get('event') == event_type]

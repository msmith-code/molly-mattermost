#!/usr/bin/env python3
"""Seed the time-off demo: a People Ops team where Alex is out and Blake covers.

Needs a dev server running PTO-1's time-off API with local mode on
(ServiceSettings.EnableLocalMode), and mmctl (`make mmctl-build` in server/).
Prints ids, statuses, and the stored time off; never tokens or passwords.

    python3 .cursor/factory/demo/seed_time_off_demo.py

MM_SITE_URL defaults to http://localhost:8065, and MMCTL overrides where mmctl
is. The four users share one password: TEST_USER_PASSWORD if it's set, otherwise
one generated on the first run and kept in a file only you can read. Running it
again resets the same users and time off and skips posts that already exist.
"""
import datetime
import json
import os
import secrets
import shutil
import subprocess
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
SITE_URL = os.environ.get('MM_SITE_URL', 'http://localhost:8065').rstrip('/')
TEAM = 'pto-demo'
USERS = {
    'alex.rivera': ('Alex', 'Rivera'),
    'blake.chen': ('Blake', 'Chen'),
    'casey.morgan': ('Casey', 'Morgan'),
    'drew.patel': ('Drew', 'Patel'),
}
POSTS = {
    'alex.rivera': "Heads up: I'm out through next Friday. Blake is covering payroll approvals while I'm away.",
    'blake.chen': 'Got it. Send payroll approvals my way until Alex is back.',
    'drew.patel': "I'm planning a few days off next month and will share dates once they're set.",
}


def demo_password():
    if os.environ.get('TEST_USER_PASSWORD'):
        return os.environ['TEST_USER_PASSWORD'], 'the TEST_USER_PASSWORD secret'
    folder = Path(tempfile.gettempdir()) / 'time-off-demo'
    folder.mkdir(mode=0o700, exist_ok=True)
    path = folder / 'demo-password'
    if not path.exists():
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, 'w') as f:
            f.write('Demo-' + secrets.token_urlsafe(12) + '-9a\n')
    return path.read_text().strip(), str(path)


def find_mmctl():
    for candidate in (os.environ.get('MMCTL'), REPO / 'server' / 'bin' / 'mmctl', shutil.which('mmctl')):
        if candidate and Path(candidate).is_file():
            return str(candidate)
    raise SystemExit('mmctl not found: run `make mmctl-build` in server/, or set MMCTL.')


MMCTL = find_mmctl()


def mmctl(*args, check=True):
    result = subprocess.run([MMCTL, '--local', *args], capture_output=True, text=True)
    if check and result.returncode != 0:
        raise SystemExit(f'mmctl {" ".join(args[:2])} failed: {result.stderr.strip()[:300]}')
    return result


def api(method, path, token=None, body=None):
    headers = {'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(SITE_URL + path, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(request) as response:
            raw = response.read()
            return response.status, response.headers, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as err:
        raise SystemExit(f'{method} {path} -> {err.code}: {err.read()[:300]!r}')


def tours_off(uid):
    steps = [
        ('tutorial_step', uid, '999'),
        ('crt_thread_pane_step', uid, '999'),
        ('onboarding_task_list', 'onboarding_task_list_show', 'false'),
        ('onboarding_task_list', 'onboarding_task_list_open', 'false'),
    ]
    return [{'user_id': uid, 'category': category, 'name': name, 'value': value}
            for category, name, value in steps]


def main():
    if mmctl('system', 'version', check=False).returncode != 0:
        raise SystemExit('mmctl --local failed: start the server with ServiceSettings.EnableLocalMode on.')
    password, password_source = demo_password()

    if mmctl('team', 'create', '--name', TEAM, '--display-name', 'People Ops', check=False).returncode == 0:
        print(f'team {TEAM}: created')
    else:
        print(f'team {TEAM}: already exists')
    for username, (first, last) in USERS.items():
        created = mmctl('user', 'create', '--email', f'{username}@example.com', '--username', username,
                        '--password', password, '--firstname', first, '--lastname', last, check=False)
        if created.returncode == 0:
            print(f'user {username}: created')
        else:
            mmctl('user', 'activate', username)
            mmctl('user', 'change-password', username, '--password', password)
            print(f'user {username}: existed, activated, password reset')
    mmctl('team', 'users', 'add', TEAM, *USERS)
    print(f'team {TEAM}: members added')

    tokens, ids = {}, {}
    try:
        for username in USERS:
            login = {'login_id': username, 'password': password}
            _, headers, user = api('POST', '/api/v4/users/login', body=login)
            tokens[username], ids[username] = headers['Token'], user['id']
            uid = user['id']
            api('PUT', f'/api/v4/users/{uid}/preferences', tokens[username], tours_off(uid))
            print(f'user {username}: id {uid}, tours off')

        # Current windows start yesterday in UTC so they're active today for a
        # viewer in any time zone; PTO-1 only rejects windows that ended earlier.
        # Drew's starts at least two days after today in UTC, because no time
        # zone is more than a day ahead of UTC.
        today = datetime.datetime.now(datetime.timezone.utc).date()
        yesterday = today - datetime.timedelta(days=1)
        next_friday = today + datetime.timedelta(days=(4 - today.weekday()) % 7 or 7)
        first_of_next_month = (today.replace(day=1) + datetime.timedelta(days=32)).replace(day=1)
        not_before = max(first_of_next_month, today + datetime.timedelta(days=2))
        next_month_monday = not_before + datetime.timedelta(days=(7 - not_before.weekday()) % 7)
        windows = {
            'alex.rivera': {'start_date': yesterday.isoformat(), 'end_date': next_friday.isoformat(),
                            'backup_user_id': ids['blake.chen'],
                            'note': 'Family trip to Lisbon.\nBlake is covering payroll approvals.'},
            'casey.morgan': {'start_date': yesterday.isoformat(),
                             'end_date': (today + datetime.timedelta(days=1)).isoformat(),
                             'backup_user_id': '', 'note': ''},
            'drew.patel': {'start_date': next_month_monday.isoformat(),
                           'end_date': (next_month_monday + datetime.timedelta(days=4)).isoformat(),
                           'backup_user_id': '', 'note': 'Holiday'},
        }
        for username in USERS:
            path = f'/api/v4/users/{ids[username]}/time_off'
            if username in windows:
                status, _, _ = api('PUT', path, tokens[username], windows[username])
                print(f'time off {username}: PUT {status}')
            else:
                status, _, _ = api('DELETE', path, tokens[username])
                print(f'time off {username}: DELETE {status}')

        _, _, channel = api('GET', f'/api/v4/teams/name/{TEAM}/channels/name/town-square', tokens['alex.rivera'])
        _, _, recent = api('GET', f'/api/v4/channels/{channel["id"]}/posts?per_page=200', tokens['alex.rivera'])
        posted = {(post['user_id'], post['message']) for post in recent['posts'].values()}
        for username, message in POSTS.items():
            if (ids[username], message) in posted:
                print(f'post {username}: already there')
                continue
            body = {'channel_id': channel['id'], 'message': message}
            status, _, _ = api('POST', '/api/v4/posts', tokens[username], body)
            print(f'post {username}: {status}')

        for username in USERS:
            _, _, user = api('GET', f'/api/v4/users/{ids[username]}', tokens['casey.morgan'])
            print(f'stored {username}: props.timeOff = {user.get("props", {}).get("timeOff", "(none)")}')
    finally:
        for token in tokens.values():
            api('POST', '/api/v4/users/logout', token)

    print(f'today in UTC: {today}; next Friday: {next_friday}')
    print(f'Sign in as casey.morgan at {SITE_URL}/{TEAM}/channels/town-square '
          f'with the password from {password_source}.')


if __name__ == '__main__':
    main()

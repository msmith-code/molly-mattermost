---
name: validate
description: >-
  Validates an implemented ticket end to end. Runs the full unit and integration suites and the
  quality gates for everything the ticket touched, restarts the server on the branch's code, runs
  the ticket's user journey against it with real sessions, and checks the API responses, websocket
  events and Postgres rows against temp-docs/<TICKET ID>-plan.md. For tickets with UI, it also walks
  the journey in a real browser with the computerUse subagent, records the screen and saves
  screenshots. It saves proof to temp-docs/<TICKET ID>-artifacts/ and reports failures for the
  implement skill to fix. Use when the user says "validate <TICKET ID>" or "/validate", or asks to
  prove a ticket works after implement.
disable-model-invocation: true
---

# Validate a ticket end to end

Invoke as `/validate <TICKET ID>` on the ticket branch, after [implement](../implement/SKILL.md).
Inputs: `temp-docs/<TICKET ID>-plan.md` (the expected behaviour) and the branch's commits. Output:
`temp-docs/<TICKET ID>-artifacts/` with logs, a summary, and screenshots and a recording for UI tickets.

```
Progress:
- [ ] 0. Start Docker, the server and the webapp if they aren't running
- [ ] 1. List what the ticket touched and pick the suites
- [ ] 2. Run the suites and quality gates
- [ ] 3. Restart the server on the branch's code
- [ ] 4. Run the API journey: REST, websocket and Postgres checks
- [ ] 5. UI tickets only: walk the journey in a browser, record it, take screenshots
- [ ] 6. Write the summary, scan for secrets, copy the proof
- [ ] 7. Report: all passed, or the failures for implement
```

## Rules

- **Don't edit product code or tests.** Validate only reports. Fixing is implement's job; hand it the
  failure report from step 7. You may fix the *environment* (start a container or restart the server) and rerun.
- **Credentials:** refer to them only by environment variable name. Admin: `PW_ADMIN_USERNAME` and
  `PW_ADMIN_PASSWORD`; when unset, read Playwright's defaults from
  `e2e-tests/playwright/lib/src/test_config.ts` in code, never with `cat`, `grep` or `sed` output.
  Create fresh regular users with generated passwords for every run. Never print a password, a
  session token or the database `DataSource`.
- If a token is ever printed, revoke that user's sessions (`POST /api/v4/users/{id}/sessions/revoke/all`),
  confirm the old token gets 401, and report it.
- Write every artifact under `temp-docs/<TICKET ID>-artifacts/`. `temp-docs/` is gitignored, so never commit it.

The helper scripts live next to this file. A ticket branch cut from master may not have them yet, so
set `V` to wherever they are:

```bash
V=.cursor/skills/validate
[ -f $V/journey_lib.py ] || { V=temp-docs/validate; mkdir -p $V; git fetch -q origin cursor/code-factory-0d25 && \
  git archive FETCH_HEAD .cursor/skills/validate | tar -x --strip-components=3 -C $V; }
```

## 0. Start the environment

A new worker starts with neither the server nor the webapp running. Check first:

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8065/api/v4/system/ping   # 200 = server up
tmux -f /exec-daemon/tmux.portal.conf ls                                          # mm-server, mm-webapp?
docker ps --format '{{.Names}}'                                                    # mattermost-postgres, mattermost-redis?
```

If `docker ps` fails, run `.cursor/scripts/cloud-agent-start.sh`. If Docker still isn't available,
that's an environment failure: report it and stop.

Start whatever is missing. Use these commands (each in its own tmux session, and leave both running):

- Server: `cd server && ENABLED_DOCKER_SERVICES='postgres redis' make run-server` in a tmux session named `mm-server`
- Webapp watcher: `cd webapp && make run` in a tmux session named `mm-webapp`

```bash
T="tmux -f /exec-daemon/tmux.portal.conf"; R=$(git rev-parse --show-toplevel)
$T has-session -t =mm-server 2>/dev/null || $T new-session -d -s mm-server -c "$R" -- bash -l
$T send-keys -t mm-server:0.0 "cd $R/server && ENABLED_DOCKER_SERVICES='postgres redis' make run-server" C-m
$T has-session -t =mm-webapp 2>/dev/null || $T new-session -d -s mm-webapp -c "$R" -- bash -l
$T send-keys -t mm-webapp:0.0 "cd $R/webapp && make run" C-m
```

Only send a command to a session that isn't already running one. The first server start builds
everything and can take several minutes. Poll the ping until it returns 200, then check that
`http://localhost:8065/` returns 200 (the webapp bundle is served).

Any test or journey step that sends email (password reset, invitations, email verification,
notifications) needs Inbucket on port 9001, which `postgres redis` doesn't start:

```bash
docker ps --format '{{.Names}}' | grep -q mattermost-inbucket || docker run -d --name mattermost-inbucket --restart always \
  -p 9001:9001 -p 10025:10025 -p 10110:10110 -e INBUCKET_WEB_ADDR=0.0.0.0:9001 \
  -e INBUCKET_POP3_ADDR=0.0.0.0:10110 -e INBUCKET_SMTP_ADDR=0.0.0.0:10025 inbucket/inbucket:3.1.1
```

## 1. What the ticket touched

```bash
git fetch origin master && git diff --name-only origin/master...HEAD
```

Map each touched path to its suite. Run the **whole** suite for each touched package or folder, not
only the new tests, because regressions hide in the existing ones.

| Touched | Suite |
|---|---|
| `server/public/model/*` | the whole model package (`server/public` is its own Go module) |
| `server/channels/app/<area>*.go` | every `Test*` in that area's `_test.go` files, plus the tests for any existing function the change edited |
| `server/channels/api4/<area>*.go` | the same, in api4 |
| `server/channels/store/**` | that store's tests (`go test ./channels/store/sqlstore/ -run ...`) |
| `webapp/platform/client/**` | the whole client Jest suite |
| `webapp/channels/src/<folder>/**` | Jest for that folder (for example `src/utils/`, or a component's folder) |
| `e2e-tests/playwright/specs/**` | those specs (step 4) |
| `api/v4/source/**` | `make build-v4` in `api/` |
| `server/i18n/en.json` | the api4 test that checks error ids are translated, if there is one |

## 2. Suites and quality gates

Save each command's full output to its own log in `temp-docs/<TICKET ID>-artifacts/`, and record its exit code.

Run only the rows that apply to what the ticket touched, one log per suite. `<pkgs>` is the
touched Go packages from step 1, run from `server/` (and from `server/public/` for packages there):

```bash
A=$(git rev-parse --show-toplevel)/temp-docs/<TICKET ID>-artifacts; mkdir -p $A
cd server/public && go test ./model/ -count=1 -v > $A/go-model.log 2>&1; echo "model exit $?"
# Build an exact -run list from the touched test files' function names:
names() { grep -ho '^func Test[A-Za-z0-9_]*' "$@" | sed 's/^func //' | sort -u | paste -sd'|'; }
cd server && go test ./channels/<pkg>/ -run "^($(names channels/<pkg>/<area>_test.go ...))\$" -count=1 -v -timeout 90m > $A/go-<pkg>.log 2>&1   # once per touched package (app, api4, ...)
cd server && go test ./channels/store/sqlstore/ -run "^($(names channels/store/sqlstore/*_test.go ...))\$" -count=1 -v -timeout 90m > $A/go-store.log 2>&1   # store wrappers call storetest from sqlstore
cd webapp/platform/client && npx jest --verbose > $A/jest-client.log 2>&1
cd webapp/channels && npx jest src/<folder>/ --verbose > $A/jest-<folder>.log 2>&1   # once per touched folder
cd webapp && npm run check-types > $A/check-types.log 2>&1
cd webapp/channels && npx tsc -b --force > $A/check-types-force.log 2>&1   # tsc -b alone can pass from its cache
cd <workspace> && npx eslint <changed files in that workspace> >> $A/eslint.log 2>&1   # eslint.config.mjs is per workspace
cd server && gofmt -l <touched .go files outside server/public/> > $A/gofmt-vet.log 2>&1; go vet <server-module pkgs as ./...> >> $A/gofmt-vet.log 2>&1
cd server/public && go vet <public-module pkgs as ./...> >> $A/gofmt-vet.log 2>&1
go install github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.12.2
cd server && $(go env GOPATH)/bin/golangci-lint run <server-module pkgs as ./...> > $A/golangci-lint.log 2>&1
cd server/public && $(go env GOPATH)/bin/golangci-lint run <public-module pkgs as ./...> >> $A/golangci-lint.log 2>&1
```

Run long Go suites in their own tmux session (for example `<ticket>-go-suites`) and poll the logs.

Count results from the logs: `grep -c '^--- PASS'`, `'^--- FAIL'` and `'^--- SKIP'` for Go, and the
`Tests:` line for Jest. Then sort each failure, skip or warning:

- **Environment.** For example, `connection refused` on 9001 means Inbucket is missing. Fix the environment, rerun only that test, and keep both logs.
- **Already on master.** A skip or lint warning counts only if it's on a line the ticket changed.
  Compare with `git diff -U0 origin/master...HEAD -- <file>`. Note those that are already on master and move on.
- **Real.** Anything else is a failure for step 7.

## 3. Restart the server on the branch's code

The server doesn't reload Go code, so a server started earlier may still run old code.

```bash
cd server && make stop-server
tmux -f /exec-daemon/tmux.portal.conf send-keys -t mm-server:0.0 "cd $(git rev-parse --show-toplevel)/server && ENABLED_DOCKER_SERVICES='postgres redis' make run-server" C-m
```

(Create `mm-server` first, as in step 0, if it doesn't exist.) Wait for ping 200, then prove the
server runs the branch's code. If the ticket added a route, call it without a session: 401 is right,
and 404 means the server is still running old code. Otherwise, check one behavior the ticket changed,
or compare the server process start time with the last commit time.

## 4. API journey against the running server

Turn the plan's validation journey (and its expected results) into a script,
`temp-docs/<TICKET ID>-journey.py`, built on [journey_lib.py](journey_lib.py). The library logs every curl
call with secrets redacted, signs in the admin as described in the Rules, creates users and teams,
reads Postgres in the `mattermost-postgres` container, and records websocket events through
[ws_listen.mjs](ws_listen.mjs). Write one `j.expect(...)` per thing the plan promises:

- **REST:** the status and body of every step. For errors, check the exact error `id`, and check that
  each rule has its own id when the plan says so.
- **Permissions:** the callers who must be refused (403, or 404 where the plan says so) are refused,
  and the refused request changed nothing.
- **Postgres:** read the row the step writes (in whatever table the plan names) after each write, and
  after each rejected write. Check the stored value, and that the row's update timestamp (usually
  `updateat`) didn't move when nothing should have been written.
- **Websocket:** when the plan promises events, open listeners *before* the first step, one for the
  actor and one for another user who should be notified. At the end, check that the events arrived in
  order with the expected payloads, that there were no events for rejected or no-op requests, and that
  any timestamps in them match the database writes.
- **Playwright:** if the ticket has specs, run them too:
  `cd e2e-tests/playwright && npx playwright test <specs> --project=chrome --no-deps --reporter=list > $A/playwright.log`.

```python
import sys; sys.path.insert(0, '<the $V directory>')
from journey_lib import Journey
j = Journey('temp-docs/<TICKET ID>-artifacts/validation-journey.log')
admin = j.login_admin()
team = j.create_team(admin)
a, a_token = j.create_user(admin, 'a', team)
watch = j.listen('A (self)', a_token)
status, body, raw, _ = j.curl('<METHOD>', '/<route from the plan>', a_token, {...}, label='1. A does X')
j.expect('step 1 status', status, 200)
rows = j.sql(f"select <columns>, updateat from <table> where id = '<id>'", 'after step 1')
events = watch.events('<websocket event from the plan>')
sys.exit(j.finish())
```

Run it from the repository root: `python3 temp-docs/<TICKET ID>-journey.py`. Copy the script into
the artifacts folder too. If the server's default settings make a case unreachable (for example, user
visibility is unrestricted), say which case and which automated test covers it instead.

## 5. UI tickets: walk the journey in a browser

Skip this step when the ticket changes no UI (no `webapp/channels/src/components/**` or other rendered
files). Otherwise:

1. Create the journey's users with `journey_lib` (fresh regular users with generated passwords). Write
   their usernames and passwords to `temp-docs/<TICKET ID>-ui-users.json` (mode 600). Keep that file
   *outside* the artifacts folder, and delete it at the end. Never give the admin password to the subagent.
2. Start recording with the `RecordScreen` tool (`START_RECORDING`).
3. Launch the `computerUse` subagent (the `Task` tool, `subagent_type: computerUse`). In its prompt, include:
   - the URL (`http://localhost:8065`);
   - the path to the users file, with the instruction to type passwords into the login form, never echo them, and never show them in a screenshot;
   - the journey steps from the plan, and what each screen must show;
   - an instruction to save a screenshot after every step to `/opt/cursor/artifacts/<TICKET ID>/screenshots/<NN>-<step>.png`;
   - an instruction to report PASS or FAIL per step, with what it actually saw.
4. Save the recording (`SAVE_RECORDING`, named `<TICKET ID>-ui-journey`). Copy the screenshots into
   `temp-docs/<TICKET ID>-artifacts/screenshots/`.
5. Check the UI result against the API: after each UI step, read the same state through the API or
   Postgres, and add those checks to the log.
6. Use the `videoReview` subagent on the recording to confirm it shows the steps you report.
7. Deactivate the UI users (`DELETE /api/v4/users/{id}` as admin), then delete the users file.

## 6. Proof

Write `temp-docs/<TICKET ID>-artifacts/summary.md`:

```markdown
# <TICKET ID> validation
Branch `<branch>` at `<sha>`, <date and time with zone>. Result: PASSED | FAILED (<n> failures).

## Suites
| Suite | Command | Result | Log |   <- one row per suite and gate, with counts; explain every skip, warning and rerun

## Server
How it was started or restarted, the process start time, how you proved it runs the branch's code (step 3), and any containers you started.

## Journey: <passed>/<total> checks
| Step | REST | Postgres | Websocket |   <- one row per plan step
Cases not covered, and why.

## UI journey (UI tickets)
One line per step with PASS or FAIL and its screenshot; the recording name.

## Failures
(see step 7)
```

Then run the secret scan and copy the proof (the scan exits 1 when it finds anything):

```bash
python3 $V/scan_secrets.py temp-docs/<TICKET ID>-artifacts   # must print "clean"
mkdir -p /opt/cursor/artifacts/<TICKET ID>/validation && cp -r temp-docs/<TICKET ID>-artifacts/. /opt/cursor/artifacts/<TICKET ID>/validation/
```

## 7. Report

Tell the user the result first, then show every check with PASS or FAIL: a table per suite, and the
numbered journey checks.

**If anything failed**, add a `## Failures` section to `summary.md`, and copy it to
`temp-docs/<TICKET ID>-validation-failures.md` for implement. Write one entry per failure:

```markdown
### F<n>: <check or test name>
- Where: <suite, test or journey step>, log `temp-docs/<TICKET ID>-artifacts/<log>`, line <n>
- Expected (plan section <x>): <...>
- Actual: <status, body, row or event, with secrets redacted>
- Reproduce: <the single command or curl call>
- Likely cause: <file and function, if the log points to one>, or "unknown"
- Kind: code | environment (fixed and rerun: yes/no)
```

Then tell the user that implement should fix these entries (`/implement <TICKET ID>`), and that
validate should run again afterwards. Don't fix the code yourself.

---
name: validate
description: >-
  Fourth step of the factory loop. Proves a ticket works in the running app, not
  just in unit tests: runs the suites, restarts the app from the branch, walks the
  ticket's user journey as real users, checks API, database, and websocket state,
  and saves the proof to temp-docs/<TICKET ID>-artifacts/. Use for "/validate
  <ticket>" or when the implement-task worker finishes implementing.
disable-model-invocation: true
---

# Validate

The question this step answers: would the person who wrote the ticket accept it?
Every acceptance criterion needs evidence from something you ran. If validation
fails, go back to the implement skill with the failure, then validate again from
the top.

## 1. Run the suites

Run the ticket's tests and the neighbours of everything you changed, and save each
result to `temp-docs/<TICKET ID>-artifacts/<suite>.log`:

- The whole Go package for model changes (`cd server/public && go test ./model`).
- Existing API and app tests for the feature you touched, by name (for a user props
  change: `TestGetUser$|TestPatchUser$|TestUpdateUser$|TestCreateUser$` plus the
  pattern you mirrored).
- The whole `webapp/platform/client` Jest package if the client changed, and every
  webapp test file you added or touched.
- `cd webapp/channels && npm run check-types`, ESLint on touched files, `gofmt -l`,
  `go vet` and `golangci-lint` on touched packages (commands in the implement
  skill), and `cd api && make build-v4` if docs changed.

Then mutation-check the tests that scaffold listed as passing against the stubs
or as guards. For each one, make the breaking change it names, run that test
alone, confirm it fails, and restore the file (`git diff` must be clean). The
change must break only the step the check is there for. For a check after an
event (a failed load, a reply), change only what happens after it: a change
that also shows up earlier fails an earlier check and proves nothing about the
later one. Save the output to `mutation-check.log`. A test that still passes
proves nothing: fix it through the scaffold rules (in a separate, labelled
commit) before going on.

## 2. Run the app from this branch

The dev server doesn't reload Go code. After any server change, restart it:

```bash
ps -eo pid,args | grep -E 'go run .*cmd/mattermost' | grep -v grep   # the go run parent
ss -ltnp 'sport = :8065'          # the server itself; go run may start it from the build cache
kill <those PIDs>     # specific PIDs only; never pkill -f or killall
tmux -f /exec-daemon/tmux.portal.conf send-keys -t mm-server:0.0 \
  "cd <repo root>/server && ENABLED_DOCKER_SERVICES='postgres redis' make run-server 2>&1 | tee /tmp/mm-server.log" C-m
```

Keep the webapp watcher (`make run` in `webapp/`, tmux session `mm-webapp`)
running; it rebuilds the bundle and the `platform/*/lib` packages Playwright uses.
If the sessions don't exist, create them with the same commands.

Playwright's setup resets the server config through the API to its test
defaults (bot creation, access tokens, audit, and local mode off; salts
regenerated). Copy `server/config/config.json` aside before changing settings,
run the journey and live checks before Playwright, and put the copy back with the
server stopped when you're done.

Then confirm:

- `curl -s -o /dev/null -w '%{http_code}' localhost:8065/api/v4/system/ping` and
  `localhost:8065/` both return `200`.
- New routes are live: an unauthenticated call returns `401`, not `404`.
- The server is prepared like CI (admin user and `e2e-tests/.ci/server.prepare.sh`
  settings; see the scaffold skill if Playwright setup fails).

## 3. Walk the journey

Use the ticket's **Journey to validate** section as the script, step by step, as
real users with real sessions. Create fresh users per run so results don't depend
on leftover data. The unlicensed dev server allows 250 active non-bot users, and
fresh users per run add up. To free room, deactivate only users your ticket's
runs created: match the spec's username prefixes and the creation times in your
own run logs, never prefixes alone (other tickets' specs use the same prefixes).
Save the list with an undo command
(`server/bin/mmctl --local user activate <id> ...`) and say whose users they
were.

**UI tickets.** Two kinds of proof:

1. Run the Playwright spec with traces:
   `npx playwright test <spec> --project=chrome --trace on --reporter=list,html`.
   Date-dependent UI: also run with `TZ=America/Los_Angeles` (the browser takes the
   runner's timezone) to catch off-by-one-day bugs.
2. Walk the journey in a real browser with the `computerUse` subagent, recording
   the screen. Tell it the URL, the users to log in as, every step, and what to
   check at each one, including keyboard-only use for anything interactive. Ask it
   to report anything that looks wrong, not just whether the steps passed.
   Save the recording and key screenshots. If you can't start a `computerUse`
   subagent (a Task subagent on the coordinator's machine can't), say so in the
   summary's **Not covered** row and ask the coordinator to record the
   walkthrough before approval. Until it does, the Playwright screenshots and
   traces are the UI proof.

**API tickets.** Write `temp-docs/<TICKET ID>-artifacts/journey.sh` (or `.mjs`)
that creates the users, runs each step, and prints `PASS`/`FAIL` per check with
the status code and error id, exiting non-zero on any failure.

The journey covers every rejection in the ticket and every cell of the plan's
callers × targets table that the running app can show. If you leave a case out,
name it in the summary along with the automated test that covers it.

Some cells need setup the dev server doesn't allow by default. It runs
unlicensed, so the API won't assign `system_user_manager` (or other new system
roles) or create guests. For a caller who needs one permission, add it to
`system_user` for those steps only and restore the role in a `trap`. For a bot's
own token, turn on `ServiceSettings.EnableUserAccessTokens`. Restore every
setting and role you change, and list them in the summary.

`temp-docs/` isn't committed, so nobody else can re-run a script that lives
there. If a live check would be useful again (a websocket event, a permission
matrix), make it a test in the PR too: compare the journey's cells with the
committed tests and send any cell that only the journey covers back through
scaffold, in a labelled commit.

## 4. Check the state behind the UI

Don't stop at "the request returned 200". Show where the data ended up:

- **Database.** Read the password from the server config, never print it:
  ```bash
  PGPASS=$(python3 -c "import json,urllib.parse; print(urllib.parse.urlparse(json.load(open('server/config/config.json'))['SqlSettings']['DataSource']).password)")
  docker exec -e PGPASSWORD="$PGPASS" mattermost-postgres psql -h localhost -U mmuser -d mattermost_test -tAc "<query>"
  ```
  Check the value after each write, that rejected requests changed nothing, and
  that clearing removes data.
- **Websocket.** If the ticket promises live updates, prove them: open
  `ws://localhost:8065/api/v4/websocket` as another user (Node's global
  `WebSocket`, then send `{"seq":1,"action":"authentication_challenge","data":{"token":...}}`),
  make the change, and wait for the event.

- **Audit records.** The server reads `ExperimentalAuditSettings` only at
  startup, so set `FileEnabled` and `FileName` with `./bin/mmctl --local config set`
  before restarting. The file lands in `server/` (git-ignored). Check that each
  request that reached the handler left one record with the right status, that
  parameters show the request as sent, and that nothing private (free text,
  tokens) is in any record, including records for the parent object. A "never
  logged" check only proves something if the private field had a distinctive
  value on every path that could carry it, so give every write in the journey
  one, then search the whole file for it.

If a criterion has no automated test (a websocket event, a log line), prove it
live here and say so in the summary.

## 5. Credentials

Refer to credentials only by env var name. Locally, the Playwright defaults in
`e2e-tests/playwright/lib/src/test_config.ts` apply; in Cloud, set
`PW_ADMIN_USERNAME`, `PW_ADMIN_PASSWORD`, and any `TEST_USER_PASSWORD` as Cloud
Agent secrets in the Cursor dashboard. Generate passwords for throwaway users at
runtime. Redact `"password"` fields in logs, allowing spaces around the colon
(Python's `json.dumps` writes `"password": "…"`), never log tokens (including access
tokens that come back in a response body: fetch those outside the logging
helper), and never run scripts that hold tokens with `bash -x`.

Traces and HTML reports record every request's cookies and auth headers. Read
them only through a script that prints allowlisted fields (method, path, status,
the body fields you check); never print raw entries or headers. Redact `Cookie`,
`Set-Cookie`, `Authorization`, `X-CSRF-Token`, and token fields before copying a
trace to `/opt/cursor/artifacts/`, then scan the copies, including files inside
zips and the report data each HTML report embeds. If a token is printed anyway,
end that session (deactivate the throwaway user) and say so in the summary.

## 6. Write the proof

Create `temp-docs/<TICKET ID>-artifacts/validation-summary.md` with:

1. A table of acceptance criteria → the tests, journey steps, and logs that prove
   each one.
2. A table of suites run and their results.
3. Notes for the reviewer: deviations from the plan, open questions, anything that
   failed and how it was fixed (one line per validate iteration).

When running as a Cloud Agent, copy the summary, logs, screenshots, and recordings
to `/opt/cursor/artifacts/<TICKET ID>/` so they show up in the agent's results.

If anything failed, don't write a passing summary. Hand the failure (command,
output, what you expected) back to the implement skill, fix it, and run this skill
again from step 1. When everything passes, hand off to the request-review skill.

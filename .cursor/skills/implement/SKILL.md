---
name: implement
description: >-
  Reads temp-docs/<TICKET ID>-plan.md and the failing tests written by the
  scaffold skill, writes the code, and revises it until every one of those
  tests passes, without editing any test. Commits one commit per plan subtask
  on the ticket branch, runs the plan's quality gates and validation journey,
  then pushes and opens the PR. Use when the user says "implement <TICKET ID>",
  "/implement", or asks to make the scaffolded tests pass.
disable-model-invocation: true
---

# Implement a plan against its scaffolded tests

Invoke as `/implement <TICKET ID>` (for example `/implement RMFB-1`). Run it after
[scaffold](../scaffold/SKILL.md): the tests are the specification, and they never change.

```
Progress:
- [ ] 1. Read the plan, find the test commit, record the baseline
- [ ] 2. Implement each subtask in dependency order, one commit each
- [ ] 3. Run the quality gates
- [ ] 4. Run the validation journey against the running server
- [ ] 5. Prove the tests are unchanged, push, open the PR, report
```

## The rule

**Never edit, delete, skip or weaken a test file**: `*_test.go`, `*.test.ts(x)` or
`*.spec.ts`, including helpers in those files. Don't add `t.Skip`, `.skip`, `.only` or
build tags. Don't loosen a matcher. If a test looks wrong or contradicts the plan, stop and
tell the user which test, what it asserts, and why. Don't work around it in code that only
exists to satisfy the test.

## 1. Baseline

- Read `temp-docs/<TICKET ID>-plan.md` in full: subtasks and their dependencies, error ids,
  the permission matrix, other write paths, and the validation journey.
- Check out the ticket branch (`cursor/<ticket-id>-<suffix>`). Find the last commit that
  touched test files (the scaffold commits), and record it as `TEST_COMMIT`:
  ```bash
  git log --oneline -- '*_test.go' '*.test.ts' '*.test.tsx' '*.spec.ts' | head -3
  ```
- Read every test file from that commit, plus each stub it calls. Map tests to subtasks.
- Run the suites once to confirm they all fail on assertions before you start (the
  scaffold skill's `check_go_failures.py` helps for Go).

## 2. Implement, one commit per subtask

Follow the plan's subtask order (respect "depends on"). For each subtask:

1. Read the existing code the plan says to copy, and match its idiom, error ids, audit records
   and logging.
2. Replace the stub with real code. Remove placeholder sentinels and `not_implemented` ids.
3. After every Go change, run `go build ./...` (from `server/`) and `go vet` on the package.
   Then run that subtask's tests and revise until they pass.
4. If the subtask edits existing code (a handler, a sanitizer, a conversion, a store method),
   also run that code's existing tests. Find them with `rg -l '<FuncName>\(' --glob '*_test.go'`
   (or `--glob '*.test.ts*'`), and build an exact `-run "^(TestA|TestB)$"` list from their names.
5. Commit only that subtask's files, by path, with the subject
   `<TICKET> S<n>: <what changed>`. Never run `git add -A` (`temp-docs/` may be untracked).

When two subtasks can only be tested together (for example API handlers and the Go client
the API tests call), implement both, test them together, then make two commits. Subtasks
that are tests only (already written) or docs-only need no code commit. Say so in the report.

### Problems seen before

| Symptom | Cause | Fix |
|---|---|---|
| A malformed path id (such as `not-an-id`) gets 404, but the test expects 400 | The single-item routers in `server/channels/api4/api.go` (`BaseRoutes.User`, `.Channel`, `.Team`, `.Post`, ...) match ids against `[A-Za-z0-9]+`, so an id with any other character never reaches your handler | Register on the parent router with an unrestricted variable (`BaseRoutes.Users` with `/{user_id}/...`, `BaseRoutes.Channels` with `/{channel_id}/...`, and so on), so the handler's `c.Require<Thing>Id()` returns 400 |
| `make i18n-extract` deletes your new strings | The extractor only finds ids passed as literals to `NewAppError`/`T` | Pass each id literally; don't route ids through a helper |
| `make i18n-extract` deletes many unrelated ids | Their code is in the enterprise repo, which isn't checked out | Restore `en.json` and commit only your entries, in sorted order |
| A test sees an error id come back untranslated | The string is missing from `server/i18n/en.json` (or the webapp's `i18n/en.json`) | Add it in id-sorted order |
| A test expects one uniform error for several causes, but `DetailedError` differs | The test runs with `EnableDeveloper=true`, which keeps `DetailedError` | Build each variant with the same id, message and an empty detail, and log the cause at debug |
| A test that loads the module in a child Node process (timezone, locale) fails on import | The module has a runtime import | Keep that module free of runtime imports (`import type` only) |

## 3. Quality gates

Run each gate on the packages and files the branch touched, and fix anything it reports
(without touching tests). `server/public` is its own Go module, so run its packages from there:

```bash
git diff --name-only origin/master...HEAD -- 'server/*.go' | xargs -n1 dirname | sort -u   # repo-relative (server/channels/app, server/public/model)
# After cd server, use ./channels/... (drop the server/ prefix). After cd server/public, use ./model/... (drop server/public/).
cd server && go build ./... && go vet <touched server packages as ./...>
go install github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.12.2
cd server && $(go env GOPATH)/bin/golangci-lint run <touched server packages as ./...>
cd server/public && go vet <touched public packages as ./...> && $(go env GOPATH)/bin/golangci-lint run <touched public packages as ./...> && go test <touched public packages as ./...> -count=1   # whole packages
cd server && make i18n-extract && git diff i18n/en.json   # when you added server strings: no removals of yours; then git checkout i18n/en.json
cd webapp && npm run check-types && (cd <workspace> && npx eslint <changed files>)   # when the webapp changed
cd api && make build-v4                                 # when the plan touches api/v4/source
```

Commit any fix a gate needs as its own subtask commit (for example `S10`).

## 4. Validation journey and Playwright

The running dev server doesn't reload Go code. Restart it before Playwright or the journey:

```bash
cd server && ENABLED_DOCKER_SERVICES='postgres redis' make restart-server
```

Wait for `/api/v4/system/ping` to return 200. If the ticket adds a route, check that it no
longer returns 404; otherwise check some behavior the ticket changed. Then run the ticket's specs:

```bash
cd e2e-tests/playwright && npx playwright test <the specs the plan names or scaffold wrote> --project=chrome --no-deps --reporter=list
```

For the plan's journey, write a script under `temp-docs/` (not committed) that calls the API
with curl. It should check each step's expected status and error id, and save the log to
`/opt/cursor/artifacts/<TICKET ID>/validation-journey.log`.

- Credentials come only from environment variables (`MM_ADMIN_USERNAME`, `MM_ADMIN_PASSWORD`,
  or `PW_ADMIN_*`). Never print passwords or tokens, and redact every token, password and
  `Authorization` header from the log.
- Python's `subprocess.run(..., text=True)` turns curl's CRLF header lines into LF, so split
  headers on `\n\n`.
- Never print raw response headers while debugging; print header names only. If a token is
  printed anyway, revoke that user's sessions at once
  (`POST /api/v4/users/{id}/sessions/revoke/all`), confirm the old token gets 401, and report it.

## 5. Finish

1. Prove the tests are unchanged. The output must be empty:
   ```bash
   git diff "$TEST_COMMIT" HEAD -- '*_test.go' '*.test.ts' '*.test.tsx' '*.spec.ts'
   ```
2. Re-run every suite verbosely, and confirm each leaf test passes (Go `-v`, `jest --verbose`,
   Playwright list reporter).
3. Copy the logs, a per-test result list, the journey log and script, and a summary to
   `/opt/cursor/artifacts/<TICKET ID>/`. Check them for passwords or tokens first.
4. Push the ticket branch, and open the PR with `.github/PULL_REQUEST_TEMPLATE.md`. Keep the
   `release-note` block, and call out any departure from the plan for reviewers.
5. Report: a table of subtasks and commit hashes, the test results per suite, the empty diff,
   every departure from the plan, and anything you restarted or revoked.

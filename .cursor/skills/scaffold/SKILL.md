---
name: scaffold
description: >-
  Second step of the factory loop. Reads temp-docs/<TICKET ID>-plan.md and writes
  the unit, API, and Playwright tests for every subtask, plus only the
  compile-only stubs those tests need, so every suite runs and fails on its
  assertions. Use for "/scaffold <ticket>" or when the implement-task worker
  finishes planning.
disable-model-invocation: true
---

# Scaffold

Write the tests first. No implementation code: the only non-test code allowed is
the smallest stub that lets a test compile.

## 1. Read the plan

Open `temp-docs/<TICKET ID>-plan.md`. The **Test plan** section names the files to
create; the **Validation rules and error ids** table is the source for negative
cases. If the plan has no test plan, go back to the plan skill instead of
inventing one.

Every acceptance criterion needs at least one test that fails now. Write the
names of those tests next to each criterion as you go.

## 2. Stubs, not implementations

Add exactly the exported names the tests reference, with real signatures and
types, and bodies that return zero values or a "not implemented" error:

| Layer | Stub shape |
|---|---|
| Go model | Types, constants, and methods with zero-value returns (`return nil`, `return true`). |
| Go client (`server/public/model/client4.go`) | `return nil, nil, errors.New("not implemented")`. A nil `*Response` makes `CheckOKStatus` and friends fail on an assertion, not a panic. |
| Go API route | Nothing. An unregistered route returns 404, which fails status assertions cleanly. |
| Webapp types | The real type. Types are the contract, so write them fully. |
| Webapp client (`client4.ts`) | `return Promise.reject(new Error('not implemented'));` |
| Webapp utils | Real signatures returning `undefined`, `''`, or `false`. |

Stubs trip unused-parameter lint rules. Leave them: implementing removes the
errors. Never add lint disables to stubs.

## 3. Write the tests

Follow the conventions of the closest existing test in each layer:

- **Go model** (`server/public/model/<name>_test.go`): table-driven, `require` and
  `assert`, assert the exact error id and status code. Pass a fixed `now` into
  anything that depends on the date. Include a `now` in a zone far from UTC,
  where the local date differs from the UTC date.
- **Go API** (`server/channels/api4/<name>_test.go`): `mainHelper.Parallel(t)`,
  `th := Setup(t).InitBasic(t)`, `CheckOKStatus`, `CheckForbiddenStatus`,
  `CheckNotFoundStatus`, `CheckErrorID`. Write the plan's callers × targets table
  as one table-driven test, a slice of `{caller, target, method, status, error
  id}` cases, so every cell is a subtest and the plan and the test can be compared
  line by line. Add a malformed body (`th.Client.DoAPIPut` with raw text). Callers
  and targets:
  - A second logged-in user: `th.CreateClient()` plus
    `th.LoginBasic2WithClient(t, client)`.
  - A user with only one extra permission: `th.AddPermissionToRole(t,
    model.PermissionX.Id, model.TeamUserRoleId)`, then `th.App.UpdateUserRoles`
    to give them that role.
  - A guest who can't see someone: `th.CreateGuestAndClient(t)`.
  - Bots: set `*cfg.ServiceSettings.EnableBotAccountCreation = true` first.
  - Promised websocket events: `th.CreateConnectedWebSocketClient(t)`, then wait
    on `EventChannel` for the event with a timeout.
  - Audit records: copy `TestUpdatePasswordAudit` (`SetupWithServerOptionsAndConfig`
    with the `advanced_logging` test license and the audit file set to a temp
    file, then `th.Server.Audit.Flush()` before reading it). That setup logs
    `th.Client` in as the team admin, so call `th.LoginBasic(t)` to act as the
    basic user.

  The server reads its own clock, so keep exact date boundaries in the model
  tests (fixed `now`). In API tests, compute `today` once per test and keep every
  date at least a day away from a boundary, so a run across UTC midnight can't
  flip a result.

  Put table cases in a slice, not a map: Go randomizes map order. Each subtest
  sets up the state it needs (a window to clear, a value to protect) instead of
  relying on an earlier subtest. A case that sends "nothing" must still send
  something: an empty map or slice is dropped by `omitempty`, so send a non-empty
  one without the key.
- **Webapp client** (`webapp/platform/client/src/client4.test.ts`): `nock` the
  route, capture the body, assert method, path, body, and that server error ids
  come through on `ClientError`.
- **Webapp code** (colocated `*.test.ts(x)`): import testing helpers from the
  style guide's helper module, now at `tests/react_testing_utils`
  (`webapp/STYLE_GUIDE.md` still says `utils/react_testing_utils`, which no
  longer exists). When the style guide and the file you're editing disagree,
  your new lines follow the style guide and the file's existing lines stay as
  they are. `npm test` runs in UTC
  (`TZ=Etc/UTC`). Setting `process.env.TZ` inside a test does nothing, because
  Jest sandboxes `process.env`. For timezone-sensitive code, pass the timezone in,
  or spy on `Intl.DateTimeFormat` so its default `timeZone` is a zone west of UTC
  (`America/Los_Angeles`) or east of it (`Pacific/Kiritimati`). Give every rule
  that reads today's date a case at a moment when the viewer's date and the
  browser's differ in the unit that rule reads: the day for "active today", the
  year for "show the year" (New Year's Eve, west of UTC). The Jest setup fails
  tests that log unexpected `console.error`.
- **Async UI** (Jest and Playwright): a check that something is absent after a
  response, an event, or a timer (no error line, no raw id, nothing new after a
  failed load) already passes before the app has handled it. Wait for the
  handling first:
  - A response: in Playwright, start `page.waitForResponse` with the request's
    predicate before the action that sends the request, then await it and
    `response.finished()`. In Jest, `await act(...)` on the promise of a
    pass-through `jest.spyOn` of the client call.
  - An event or a timer: in Playwright, start
    `webSocket.waitForEvent('framereceived', ...)` before the action that causes
    the event, or move the clock past the timer (`page.clock.install()` before
    the page loads, then `page.clock.runFor`; a timer the page set before the
    install stays on the real clock). In Jest, dispatch the event's action, or
    advance fake timers, inside `act(...)`.
  - Then, if the app shows something once it has handled it (a line that
    appears, a count that changes), wait for that. Use two animation frames
    only when the end state is an absence.
- **Fetch once** (a hook or an effect that fetches on render): render again with
  an equal but new object, replay the update event the feature listens for (for
  another user, `user_updated` dispatches `RECEIVED_PROFILE`), and assert the
  request or dispatch count stays at one.
- **Readers of stored data** (anything that parses or compares what another
  layer wrote, in Go and TypeScript, including helpers that take an
  already-parsed struct: decoding JSON doesn't check dates): test wrong types,
  impossible values (`2026-02-30`), empty values, and reversed ranges, not just
  invalid JSON. Give the Go and TypeScript readers the same cases, including
  each language's own edge cases (JavaScript's `Date.UTC` maps years 0–99 to the
  1900s), and a nil or missing value for helpers called on optional data.
- **Redaction** (audit helpers, sanitizers, log copies): put the private text
  in the values that take the fallback branch too (wrong types, an array, a bare
  string, trailing garbage) and assert it never comes out.
- **Playwright**: API-only journeys in `e2e-tests/playwright/specs/client/`, UI
  journeys in `specs/functional/<area>/`. Each test needs a JSDoc block with
  `@objective`, a `{tag: '@<feature>'}`, and `// #` action plus `// *`
  verification comments. Create extra users with `pw.createNewUserProfile` and log
  them in with `pw.makeClient`.

## 4. Prove it's red for the right reason

Run every suite you touched and read the failures:

```bash
cd server/public && go test ./model -run '<Name>' -count=1
cd server && go test ./channels/api4 -run '<TestName>' -count=1
cd webapp/platform/client && npx jest src/client4.test.ts -t '<describe name>'
cd webapp/channels && npm test -- <path to test>
cd e2e-tests/playwright && npx tsc --noEmit -p tsconfig.json \
  && node script/lint-test-docs.js && npx prettier --check <spec> \
  && npx playwright test <spec> --project=chrome --reporter=list
```

Then run each new Go subtest on its own and confirm it fails by itself, for its
own reason. A subtest that only fails after a sibling ran is testing the
sibling:

```bash
cd server && go test ./channels/api4 -count=1 -v -run '^TestName$/^subtest_name$'   # spaces become _
```

Good failures are assertion mismatches, "not implemented", 404 from a missing
route, or nil responses. Bad failures are compile errors, panics, and setup
errors. Fix bad failures before moving on; they hide what the tests check.

Negative cases (like "returns undefined for invalid JSON") may already pass
against stubs. That's fine as long as every acceptance criterion still has a
failing test.

A test that passes against the stubs hasn't shown it can fail. List each one,
along with every guard test, in the criterion mapping, and write down the code
change that should break it. Guard tests include timezone and date-boundary
cases, regressions, fetch-once tests (broken by a request on every render), and
absence after an event (broken by something rendered only once the event is
handled). Validate makes that change and confirms the test fails. If a test for
new behaviour passes before the behaviour exists, find out why before moving on,
using the rules in step 3 (sibling state, `omitempty`). Assert the precondition
the test relies on.

Playwright setup errors are usually the local server, not the test:

- `initSetup` needs the admin from `e2e-tests/playwright/lib/src/test_config.ts`
  (overridable with `PW_ADMIN_USERNAME` and `PW_ADMIN_PASSWORD`). If login fails,
  create it with `server/bin/mmctl --local user create ... --system-admin`.
- "Changing PluginSettings.EnableUploads is not allowed" means the server lacks
  the CI settings. Apply the list in `e2e-tests/.ci/server.prepare.sh` with
  `server/bin/mmctl --local config set <Setting> <value>`.
- `@mattermost/client` and `@mattermost/types` resolve to the webapp's
  `platform/*/lib` builds. If a new client method is missing, make sure the webapp
  watcher (`make run` in `webapp/`) is running and has rebuilt them.

## 5. Save and commit

Write a short red-run summary to `temp-docs/<TICKET ID>-artifacts/scaffold-red.log`
(suite, command, pass and fail counts). For each failing test, quote the
assertion it failed on from the output of its solo run; don't explain a failure
you didn't read. Run the linters validate will run on the new test files
(`server/bin/golangci-lint run` on each Go package, ESLint on TypeScript); `go
vet` alone misses shadowing and modernize checks. Commit the tests and stubs on
their own:

```
<TICKET ID>: add failing tests and compile-only stubs for <feature>
```

From here on, the implement step must not edit these tests. If a test turns out
to be wrong, it is fixed in a separate commit with the reason in the plan's open
questions, so the reviewer sees it.

Reply with the test files, how many tests fail per suite, and the mapping from
acceptance criteria to tests.

---
name: scaffold
description: >-
  Reads an implementation plan at temp-docs/<TICKET ID>-plan.md and writes
  failing unit and E2E tests for every subtask, in each layer the plan touches
  (Go model, store, app and api4 tests; Jest tests for the webapp client, redux,
  utils and components; Playwright specs), plus only the stubs needed to compile. On
  the first round, every test must fail on an assertion, never on an import or compile
  error, and never pass. In later review rounds, a test for behaviour that already
  exists may pass; prove it with step 6 instead of forcing a failure. Use when the user
  says "scaffold <TICKET ID>", "/scaffold", or asks for
  failing tests from a plan before implementation (test-first).
disable-model-invocation: true
---

# Scaffold failing tests from a plan

Invoke as `/scaffold <TICKET ID>` (for example `/scaffold RMFB-1`). The output is
one commit on the ticket branch containing tests and compile-only stubs. Every
test fails on an assertion against those stubs, and is shown to pass against a
correct implementation that is never committed.

```
Progress:
- [ ] 1. Read the plan and pick the branch
- [ ] 2. Map each subtask to test layers
- [ ] 3. Write stubs that return placeholder values
- [ ] 4. Write the tests
- [ ] 5. Run every suite; each test must fail, or (later rounds) pass with step 6 proof
- [ ] 6. Prove tests with bug variants (environment, later-round passing tests)
- [ ] 7. Lint, type-check, commit, save artifacts, report
```

## 1. Read the plan and pick the branch

- Read `temp-docs/<TICKET ID>-plan.md`. If it is missing, stop and ask for the plan; do not
  write tests from the ticket alone.
- Collect from the plan: subtasks, endpoints and methods, error ids, the permission
  matrix (caller × target → status), every other write path for the data, limits and
  how they are counted, UI states, and any rule that depends on timezone, locale or the
  clock. Each of these becomes tests.
- Work on the ticket branch (`cursor/<ticket-id>-<suffix>`, cut from `master`), never on
  the factory branch. `temp-docs/` may not be ignored there: stage files by path and
  never run `git add -A`.

### Later review rounds

- Write tests only for what the plan's revision section adds or changes. Existing tests stay as
  they are, except a test that a feedback point is about (flaky, too weak, checks the wrong
  thing): change only what that point asks, in this round's scaffold commit, and list each change
  with the point it answers. Implement still never edits tests.
- A test for behaviour the code already has passes on the current code. Prove it can fail by
  running it against a bug variant (step 6), and record that run in place of the failing one.

## 2. Map subtasks to layers

Use only the rows the plan touches. Put each test next to the existing tests for the same
code when there are any, and follow their setup.

| Plan content | Layer | Location |
|---|---|---|
| Structs, validation, normalization, model helpers | Go unit | `server/public/model/<feature>_test.go` (separate Go module: run from `server/public`) |
| New store methods, queries, migrations | Go store | `server/channels/store/storetest/<area>_store.go`, run through `server/channels/store/sqlstore/` |
| Business rules, visibility, conversions, side effects | Go app | `server/channels/app/<feature>_test.go` |
| Routes, permission matrix, status codes, error ids, websocket events, other write paths | Go API | `server/channels/api4/<feature>_test.go` |
| Client methods | Jest | `webapp/platform/client/src/client4.test.ts` (nock) |
| Redux actions, reducers, selectors | Jest | next to the file under `webapp/channels/src/packages/mattermost-redux/src/` |
| Webapp helpers | Jest | `webapp/channels/src/utils/<feature>.test.ts` |
| Components and UI states | Jest + React Testing Library | next to the component under `webapp/channels/src/components/` |
| User journey | Playwright | `e2e-tests/playwright/specs/functional/<area>/<feature>/`, tagged `@<feature>`; drive the UI when the ticket changes UI, otherwise call the API |

Name each test after the behavior it checks. Cover every row of the permission matrix
for each method, and give each error id in the plan its own case.

## 3. Stubs

Stubs have the final signatures and exported names; their bodies are placeholders.

- **Never return a value a correct implementation could return.** If a test expects
  `nil`, `undefined`, `false`, `""`, `0` or an empty list, a stub returning that makes the
  test pass. Return a placeholder instead, such as `&T{StartDate: "not-implemented"}`,
  the string `'not-implemented'`, or `-1`.
- Go app and model functions return a 501 `*model.AppError` with id
  `api.<area>.not_implemented.app_error`. `Client4` methods return
  `&Response{StatusCode: 501}` and an error.
- TypeScript client stubs throw `new Error('not implemented')`. Prefix unused
  parameters with `_`, or add an eslint-disable for unused variables.
- Do not register routes. Playwright and api4 tests then fail on the status assertion
  (404 or 501), which is an assertion failure.
- No logic, no comments explaining the plan.

## 4. Tests

- Assert on literal expected values (JSON strings, error ids, dates), never on values
  computed by the code under test.
- Delete tests that only check a constant or type the stub needs in order to compile.
  Fold a constant into a behavioral test (`expect(count('😀'.repeat(100))).toBe(LIMIT)`).
- Pair every negative case with a positive control in the same assertion, so a stub
  that always says "no" fails:
  `expect(days.map((d) => isActive(w, d))).toEqual([false, true, true, true, false])`.
- On the first round, don't keep a test that only checks behavior that exists today
  (for example, "patch without props leaves the value alone"). Fold it into a test that
  fails, as one more step. In a later review round, keep a new test of behaviour that
  already exists and prove it with step 6 rather than folding or weakening it.
- Go: use a fixed `now`, not `time.Now()`. In api4, use `Setup(t).InitBasic(t)`, `CheckErrorID`
  and `CheckForbiddenStatus`, and read stored values through the store, not the response.
  Enable whatever config the tests need: bot creation, guest accounts with a `guests` test
  license, `EnableDeveloper` for error-leak tests.
- Leak tests: when the plan says an error must not reveal something, make every cause
  (not found, not visible, deactivated, bot) return the same error body with
  `EnableDeveloper=true`, so `DetailedError` isn't stripped.
- Playwright: don't call `pw.initSetup()` (on the dev server it fails to patch
  `PluginSettings.EnableUploads`). Use `pw.getAdminClient()`, `pw.createNewTeam`,
  `pw.createNewUserProfile` and `pw.makeClient`, and `testConfig.baseURL` for raw requests.
  Credentials come only from `PW_ADMIN_USERNAME` / `PW_ADMIN_PASSWORD`; never print them.
- Playwright specs that assert on dates or formatted text must not depend on the runner's
  timezone, locale or time of day. Pin every input the code reads: the user's own timezone and
  locale settings when the app uses those (set them through the API), and the browser's
  `timezoneId` and `locale` when it uses the browser's (`test.use` only reaches the default
  `page`; contexts a helper creates need the options passed in). Compute expected dates in that
  same zone, and freeze the browser clock (`await page.clock.setFixedTime(...)`) at an instant
  away from midnight.
- When the plan says a view updates without a reload, assert on the view while it stays open
  and another actor changes the data. Closing and reopening it doesn't test the update.
- jsdom does no layout, so CSS behaviour (wrapping, truncation, overflow, preserved line breaks)
  can only be tested in Playwright. Use the extreme input (maximum length, a long unbroken
  word, line breaks), and assert on the rendered box or text, for example
  `el.scrollWidth <= el.clientWidth` or `toHaveText` with the line breaks.

### Environment-dependent tests (timezone, locale)

Jest runs with `TZ=Etc/UTC`. Assigning `process.env.TZ` (or `LANG`) inside a test does **not**
change how `Date` or `Intl` resolve local time or the default locale, so a test like that
cannot fail. For pure helpers, run the module in a child Node process instead (Node strips
the TypeScript types on import):

```ts
import {execFileSync} from 'child_process';
import path from 'path';
import {pathToFileURL} from 'url';

const moduleURL = pathToFileURL(path.join(__dirname, '<feature>.ts')).href;

function evaluateInTimezone(processTimeZone: string, expression: string): unknown {
    const script = `import(${JSON.stringify(moduleURL)}).then((m) => process.stdout.write(JSON.stringify(${expression}) ?? 'null'));`;
    const output = execFileSync(process.execPath, ['--no-warnings', '--input-type=module', '-e', script], {
        encoding: 'utf8',
        env: {...process.env, TZ: processTimeZone}, // eslint-disable-line no-process-env
    });
    return JSON.parse(output);
}
```

The module must import nothing at runtime outside itself (type-only imports are fine). For
code that can't load alone (components, code with runtime imports), pass the timezone or
locale in explicitly (the user's timezone setting, a `locale` prop) and test with values
that differ from `Etc/UTC` and `en`, rather than relying on the process.

Passing the value in leaves the caller untested: a caller that passes the wrong value (another
user's setting, UTC, the process zone) passes every test of the unit. So also write at least one
test one level up, where the value is read from app state and passed in, at an instant where the
right source and each plausible wrong one give different results.

For each timezone case, pick a process timezone whose local date differs from the expected one at
that instant. `Pacific/Kiritimati` (UTC+14) and `Etc/GMT+12` (UTC−12) are the extremes.
For "never shifts the day" formatting, run under zones west of UTC (`America/Los_Angeles`,
`Etc/GMT+12`) and east of UTC (`Pacific/Kiritimati`, `Asia/Tokyo`). Each side catches a
different bug.

## 5. Run and check how each test fails

The server tests need Docker Postgres (`mattermost-postgres`) running.

Run one command per layer you wrote tests in, each limited to the new tests:

```bash
cd server/public && go vet ./model/ && go test ./model/ -run '<Feature>' -count=1 -v > /tmp/run-model.txt 2>&1
cd server && go test ./channels/store/sqlstore/ -run '<StoreTests>' -count=1 -v > /tmp/run-store.txt 2>&1
cd server && go test ./channels/app/ -run '<AppTests>' -count=1 -v > /tmp/run-app.txt 2>&1
cd server && go test ./channels/api4/ -run '<Feature>' -count=1 -v > /tmp/run-api4.txt 2>&1
python3 .cursor/skills/scaffold/check_go_failures.py /tmp/run-*.txt
cd webapp/channels && npx jest <new test files under src/> --verbose
cd webapp/platform/client && npx jest src/client4.test.ts -t '<describe name>' --verbose
cd e2e-tests/playwright && npx playwright test <new specs> --project=chrome --no-deps --reporter=list
```

`check_go_failures.py` reports any leaf subtest that passed or failed without a testify
assertion (for example a panic, timeout or `t.Fatal`). For Jest and Playwright, each failure
must show `expect(...)` with Expected/Received, or a `.resolves`/`.rejects` mismatch. It must
not show `Cannot find module`, `SyntaxError`, a TypeScript error or an uncaught throw.

In a later review round, a new test for behaviour that already exists may pass; run step 6
for it and keep the assertion unchanged. Do not re-stub working code or weaken assertions
just to make it fail. On the first round, fix and re-run until every other test fails on
an assertion:

| Result | Fix |
|---|---|
| Compile or import error | Add the missing stub or export |
| Passes (first round, or new behaviour not yet implemented) | Make the stub return a placeholder, strengthen the test, or fold it into one that fails |
| Passes (later round, behaviour already on the branch) | Run step 6; record proof in place of a failing run |
| Panics or throws outside an assertion | Add a `require`/`expect` guard before the line that crashes |

## 6. Prove tests with bug variants

Run step 6 for every test that still passes when it must be shown catchable: later-round
coverage of behaviour that already exists, environment-dependent Jest tests (timezone,
locale, clock), and caller-level tests that pass because only the unit was stubbed.

### Environment-dependent Jest tests

For every test whose failure depends on the environment (timezone, locale, clock):

1. Write a correct reference implementation to `/tmp/<ticket>-proof/reference.ts`, and one
   variant per bug the test should catch. Timezone examples: ignores the `timeZone` argument;
   falls back to local time instead of UTC; parses at UTC midnight but formats in local time;
   builds at local midnight but formats in UTC. Locale examples: ignores the `locale`
   argument; hardcodes English plurals. Put variants wherever the bug can live: in the unit, and
   in each caller that chooses which value to pass (for example, a caller that passes another
   user's timezone). Record which file each variant replaced.
2. Copy each variant over the file it targets (stub for first-round unit tests; real source
   when behaviour already exists), run the relevant tests with `--json`, and record pass or
   fail per test. Restore the file in a `finally` block and confirm with `cmp`. Install and
   run each caller variant the same way; list any caller you did not replace.
3. Expect: the reference passes every test in the file, and every environment-dependent
   test fails under at least one variant. If an old test set `process.env.TZ` or `LANG`,
   show it passes against a buggy variant.
4. Never commit the reference or the variants.

### Later-round and non-Jest tests

For a passing Go, Playwright, or Jest test of behaviour that already exists on the branch
(including caller-level coverage):

1. Write one variant per bug the test should catch under `/tmp/<ticket>-proof/`, named for
   the file it replaces. Record which file each variant targets and which callers have no
   variant yet.
2. Copy each variant over that file, run the matching suite (`go test -run`, `npx jest` with
   `--json`, or `npx playwright test` with `--reporter=json`), record pass or fail per test,
   then restore and confirm with `cmp`. Run caller variants the same way before restoring.
3. Expect: restored product code passes the test, and at least one variant makes the test fail.
4. Never commit the reference or the variants.

## 7. Finish

- Run `gofmt -l`, `go vet`, ESLint and `npx tsc --noEmit` on the touched webapp and
  Playwright files.
- Commit only the tests and stubs, by path, on the ticket branch, in their own commit.
  Don't push unless asked: CI will be red by design.
- Copy the logs, a per-test result list, and (if step 6 applied) the proof and the reference
  implementation to `/opt/cursor/artifacts/<TICKET ID>/`. Check them for passwords or
  tokens first.
- Report: a table of suites with test counts and failures, the fixes made, the step 6
  proof results (or that no test depended on the environment), and the commit hash.

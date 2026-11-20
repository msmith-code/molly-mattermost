---
name: implement
description: >-
  Third step of the factory loop. Works through the subtasks in
  temp-docs/<TICKET ID>-plan.md in order, writing the code that makes the
  scaffolded tests pass without editing those tests. Use for "/implement
  <ticket>" or when the implement-task worker finishes scaffolding.
disable-model-invocation: true
---

# Implement

Make the scaffolded tests pass by writing the real code, one subtask at a time.
The tests are the spec: don't edit them.

## 1. Before you start

- Read `temp-docs/<TICKET ID>-plan.md`, especially **Ordered subtasks**, **Data
  contract**, and **Validation rules and error ids**.
- Note the scaffold commit (`git log --oneline -5`). You'll use it at the end to
  prove the tests didn't change.
- Re-open the existing code the plan mirrors. Copy its structure, not its bugs.

## 2. One subtask at a time

For each subtask, in plan order:

1. Replace the stubs for that subtask with the real code.
2. Run only that layer's tests (commands are in the scaffold skill) and read the
   output. Wait for an edit to land before running the tests that check it; never
   run them in parallel with the edit.
3. If a test fails, fix the code. If you believe the test itself is wrong, stop:
   explain why in the plan's **Open questions**, fix the test in a separate commit
   that says so, and call it out in the review summary. Never weaken an assertion
   to get to green.
4. If the same failure survives three different fixes, stop looping. Record what
   you tried in **Open questions** and carry it into the review summary as a
   blocker.

Keep to the plan's scope. If you find something the plan missed, add it to
**Open questions** instead of quietly building it.

## 3. Mattermost specifics that bite

- **JSON in props.** `json.Unmarshal` still allocates the struct when one field
  has the wrong type. Return `nil` when it errors; ignoring the error (as some
  older helpers do) accepts malformed data.
- **Error ids must be literals.** Write `model.NewAppError("Where",
  "model.thing.is_valid.field.app_error", ...)` at each site. The i18n extractor
  only sees literal ids passed to `NewAppError`, `T`, and a few other known names;
  ids built by a helper or string concatenation are invisible to it.
- **Server i18n.** `server/AGENTS.md` says to run `make i18n-extract` after editing
  `server/i18n/en.json`. Without the enterprise repo checked out next to this one
  (`ls ../../enterprise`), that target deletes hundreds of enterprise-only
  strings. In that case:

  ```bash
  cd server && make i18n-extract && git checkout i18n/en.json   # builds bin/mmgotool
  ./bin/mmgotool i18n extract --portal-dir="" --contributor
  git diff i18n/en.json   # keep your new ids, revert every deletion you didn't cause
  ```

  Then give every new id a real English translation. Entries are sorted by id.
  Finally run the extractor once more on a copy and confirm it adds nothing.
- **Routes.** Register new `Init*` functions in `server/channels/api4/api.go`.
  `c.RequireUserId()` resolves `me`. Check permission before decoding the body.
- **Webapp client.** Use `this.doFetch<T>(url, {method, body})` with
  `this.getUserRoute(userId)` and friends so `me` works and errors become
  `ClientError` with `server_error_id`.
- **Dates.** Calendar dates (`YYYY-MM-DD`) are not instants. Format them in UTC
  (`timeZone: 'UTC'`) so they don't shift a day for viewers west of UTC. Build
  JavaScript dates with `setUTCFullYear(year, month - 1, day)`, not `Date.UTC`,
  which maps years 0–99 to the 1900s; Go's `time.Parse` doesn't.
- **Other users' details.** Before an error or a response says anything about
  another user (exists, deactivated, bot), call `a.UserCanSeeOtherUser(rctx,
  callerID, otherID)`. Treat users the caller can't see as missing, the way
  `getUser` in `api4/user.go` does.
- **Readers keep the writer's format rules.** Every reader of stored data, in
  every language, rejects anything the writer would never produce: impossible
  dates, empty values, reversed ranges, wrong types. That includes helpers that
  take an already-parsed struct, like an "is it active on this date" check.
  Readers don't re-apply write-time policy that legitimately changes over time,
  like "not in the past". The finish checks list the readers. Helpers that
  other code calls on a value that may be missing
  (`user.GetTimeOff().IsActiveOn(today)`) treat a nil receiver as empty.
- **Owned props keys.** Stop other writers from overwriting a key the new
  endpoints own: copy the stored value over the incoming one in `App.PatchUser`,
  `App.UpdateUserAsUser`, and every other writer the plan lists (create,
  conversions).
- **Don't edit what the caller handed you.** Maps and slices that came in a
  request are shared with the caller and with audit records, which are written
  after the handler returns. Clone before changing them (`maps.Clone`,
  `slices.Clone`), or the audit trail shows your edit instead of the request.
- **Audit.** Handlers that change a user record use `c.MakeAuditRecord(model.AuditEvent<Name>,
  model.AuditStatusFail)`, `defer c.LogAuditRec(auditRec)`, and
  `auditRec.Success()`, like `patchUser`. New events get a constant in
  `server/public/model/audit_events.go`. A field left out of records (free
  text) stays out when the value around it doesn't parse: record a fixed marker
  instead of the raw value.
- **Add steps before the point of no return.** When you add a step to an
  existing multi-step operation (a conversion, a move, a merge), put anything
  that can fail before the write that commits it, next to the operation's other
  preparation steps. Never return an error after the main write has happened.
  Guard the new step the way the preparation steps next to it are guarded (for
  example, only when the input has the thing to undo), so invalid input still
  gets the error it got before. Run the operation's existing tests to confirm.
- **API docs come from the boundary tests.** Write each limit in the OpenAPI text
  from the test that pins it. For example, a 365-day window counting both ends
  means the end is at most 364 days after the start. Name the unit (code points,
  not characters). Document every status code each method can return: the plan's
  callers × targets table plus the handler's early returns (a malformed path id
  is a 400 from `RequireUserId`). A sentence with "only", "never", "always", or
  "any" needs a test for every path it covers; otherwise narrow it to the paths
  you tested and name the ones you didn't. When docs or a contract say existing
  code already does something ("the helpers validate"), name each function and
  check each one.

Comments only state constraints the code can't show (why a value is deleted
rather than blanked, why "yesterday in UTC"). No narration. A comment that says
how data got into its current state ("checked when it was saved") must hold for
every writer the plan lists, and for later changes to what the data points at
(a user deactivated or converted to a bot). If some writers skip the check
(plugins, sync), or a later change can undo it, the comment says so.

## 4. Finish the ticket

Run all of these and fix anything that fails:

```bash
gofmt -l <touched go files>                      # must print nothing
cd server && go vet ./channels/api4/ ./channels/app/ && (cd public && go vet ./model/)
cd server && ./bin/golangci-lint run ./channels/api4/... ./channels/app/... ./public/model/...   # CI's linter; install with the version in the Makefile's golangci-lint target
cd webapp/channels && npx eslint --quiet <touched files> && npm run check-types
cd api && npm ci && make build-v4                # if API docs changed; must say "is valid"
rg -n '<stored key or its getters>' server webapp -g '!*_test.go' -g '!*.test.ts'   # every reader and writer here is in the plan and has a test
git diff --stat <scaffold commit> HEAD -- '*_test.go' '*.test.ts' '*.test.tsx' '*.spec.ts'   # must be empty
```

Commit by layer with the ticket id first, for example:

```
<TICKET ID>: add PUT/DELETE /users/{user_id}/<thing>
<TICKET ID>: add webapp <thing> client calls and helpers
<TICKET ID>: document the <thing> endpoints
```

Reply with what each commit does, the test results per suite, and anything you
added to **Open questions**. Then hand off to the validate skill.

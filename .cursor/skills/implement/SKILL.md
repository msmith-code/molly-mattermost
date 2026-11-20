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
  (`timeZone: 'UTC'`) so they don't shift a day for viewers west of UTC.

Comments only state constraints the code can't show (why a value is deleted
rather than blanked, why "yesterday in UTC"). No narration.

## 4. Finish the ticket

Run all of these and fix anything that fails:

```bash
gofmt -l <touched go files>                      # must print nothing
cd server && go vet ./channels/api4/ ./channels/app/ && (cd public && go vet ./model/)
cd webapp/channels && npx eslint --quiet <touched files> && npm run check-types
cd api && npm ci && make build-v4                # if API docs changed; must say "is valid"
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

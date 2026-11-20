---
name: plan
description: >-
  First step of the factory loop. Reads one ticket (Jira key, Linear id, or a
  backlog file under .cursor/factory/backlog/) and writes an ordered, deeply
  scoped implementation plan to temp-docs/<TICKET ID>-plan.md without changing
  any code. Use for "/plan <ticket>" or when the implement-task worker starts a
  ticket.
disable-model-invocation: true
---

# Plan

Turn one ticket into a plan another engineer could execute without asking
questions. Do not write or change code in this step.

Read [repo-map.md](repo-map.md) first: it lists where each layer of Mattermost
lives and what each kind of change drags along.

## 1. Load the ticket

| Input | How to read it |
|---|---|
| Jira key (`ABC-123`) | Atlassian MCP `getJiraIssue`; also read the parent epic and linked issues. |
| Linear id (`ABC-123` in Linear) | Linear MCP `get_issue` with relations. |
| Backlog id (`PTO-1`) or path | `.cursor/factory/backlog/<ID>.md`, plus the epic file it links to. |

If the ticket can't be loaded, stop and say which source failed. Never plan from
the title alone.

Read the epic too: it often defines a shared contract (data shape, helper names)
that every ticket must follow. If the ticket depends on another ticket, confirm the
dependency's code is on your base branch (`git log --oneline -20`, grep for its
symbols). If it isn't, stop and report the missing dependency instead of
re-implementing it.

## 2. Find the closest existing pattern

Search for the feature in the codebase that already does the most similar thing
(for example custom status for "JSON stored on the user", the DND notice for
"composer warning"). Read it end to end: model, app, API, client, store, UI, and
its tests. The plan should mirror it unless there's a stated reason not to.

## 3. Verify before you write

Every path, symbol, route, helper, and command in the plan must either exist
(you opened it) or be explicitly marked as new. Check the registration point for
new routes, the exact helper names you intend to reuse, and the semantics of
permission helpers (read their bodies, not just their names).

## 4. Write `temp-docs/<TICKET ID>-plan.md`

Create `temp-docs/` if needed (it is gitignored). Use these sections:

1. **What "done" means**: the acceptance criteria restated as observable checks,
   and which tests or validation steps will prove each one.
2. **Existing code this mirrors**: a table of pattern → new code, with paths.
3. **Data contract**: exact shapes on the wire and at rest, including encoding
   quirks (for example props values are strings, so JSON is double-encoded).
4. **Validation rules and error ids**: one row per rule, with the status code and
   a distinct i18n error id.
5. **Ordered subtasks**: numbered, each with the files it touches and what it
   depends on. Mark which can run in parallel.
6. **Edge cases**: at minimum cover:
   - **Callers × targets.** A table with a row per caller (self, system admin, a
     user whose role has only the specific permission, another user, guest,
     unauthenticated) and a column per target (regular user, system admin, bot,
     deactivated user, unknown id), for each method. Fill every cell with the
     status code; scaffold turns the table into one table-driven test. Read the
     permission helper's body to fill it in: delegated roles often behave
     differently from system admins.
   - **What errors reveal.** An error about another user, channel, or post must
     not tell the caller anything they couldn't already see. Check visibility
     first, and return the same "not found" for hidden and missing objects.
   - **Limits with units.** Say exactly what is counted (code points, UTF-16
     units, bytes, days counting both ends), trim before counting, and phrase
     each limit the same way in the plan, error text, docs, and later tickets.
   - **Every other writer.** List every path that can write the same data
     without your validation, with file and line: create, generic PATCH/PUT of
     the parent object, conversions between types (user to bot and back),
     clients that send a whole cached object back, imports, sync from other
     servers, plugins. Find them by searching, not from memory; for users,
     `rg -n 'CreateUser|UpdateUser\(|\.Patch\(|BotFromUser|SanitizeInput' server/channels server/platform`.
     Decide for each one whether to block it, and give each blocked path a test.
     For a key in a shared, client-writable map (`props`, `notify_props`), the
     default is that the new endpoints own the key: create and generic updates
     keep the stored value, conversions keep or clear it to fit the new type's
     rules (if bots can't have it, converting a user to a bot clears it), and
     trusted server-side writers (plugins, sync) are named in the docs so readers
     know to validate.
   - **What stored text can contain.** For free text the UI shows, list what
     the writers let through (line breaks, leading spaces, markup, long words
     with no spaces) and the worst case the limits allow (a 100-character note
     can be 98 line breaks), and decide how each one renders. Then work out the
     worst case again for what is shown (collapsing runs of blank lines still
     lets a 100-character note show as 67 lines). Trimming and a length limit
     still let line breaks through.
   - Timezones and date boundaries (day and year turnovers for viewers on both
     sides of UTC), idempotency (a repeated request, re-render, or event adds no
     writes or fetches), and concurrent edits.
7. **Downstream effects**: payload size, migrations, websocket events, mobile
   and plugin compatibility, API docs, and i18n. Also cover:
   - **Admin controls.** Does the pattern you mirror have a setting or feature
     flag to turn it off? Decide whether this needs one too.
   - **Audit records.** Mirror the neighbouring handlers that change the same
     object: the request as sent, the prior state, and the result. Keep free
     text out of the record, and out of every other record that logs the parent
     object (`patchUser` logs the whole user, props included), the way
     `Post.Auditable` leaves out the message.
   - **Requests.** Count the requests each view or action sends by reading the
     bodies of the loaders and actions you reuse, not their names. Batched
     loaders can send more than one (`getMissingProfilesByIds` also queues a
     status request when user statuses are on). State each count with its
     condition.
   - **Shared logic for later tickets.** Name any helper that later tickets in
     the epic will need, and put it in the layer that will call it. Say what one
     call costs under that ticket's call pattern (every render, every keystroke,
     every row), so that ticket knows whether to memoize, and on what.
8. **Test plan**: the exact test files scaffold will create, per layer: Go model
   tests, Go API tests (`server/channels/api4`), Jest tests next to the code, and
   at least one Playwright spec that walks the user journey (UI specs under
   `e2e-tests/playwright/specs/functional/`, API-only journeys under
   `e2e-tests/playwright/specs/client/`).
9. **Validation plan**: the commands validate will run and the journey it will
   walk in the running app.
10. **Open questions**: anything ambiguous in the ticket, with the default you
    chose. Don't silently widen scope; flag it.

## 5. Finish

Re-read the ticket's acceptance criteria against the plan and make sure each one
maps to a subtask and a test. Reply with the plan path and a short summary of the
subtasks and open questions.

When restarting after review feedback, keep the earlier plan and add a
**Review round <n>** section. List each feedback point with the change it leads
to, the tests that will prove it, and any ticket or epic text that needs
updating (for example a limit's unit that a later ticket repeats).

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
6. **Edge cases**: at minimum consider timezones and date boundaries, input
   limits (trim before counting, count runes not bytes), permissions (self, admin,
   other user, unauthenticated, missing target), idempotency, concurrent edits,
   deactivated users and bots, and any other path that can write the same data
   while bypassing your validation.
7. **Downstream effects**: payload size, migrations, config or feature flags,
   websocket events, mobile and plugin compatibility, API docs, i18n.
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

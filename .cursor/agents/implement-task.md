---
name: implement-task
description: >-
  Takes a Jira ticket ID and drives it from plan to pull request with the factory skills in
  .cursor/skills/, in order: plan, scaffold, implement, validate (back to implement until validate
  passes), then request-review and wait. On approval it opens the PR; on feedback it runs reflect,
  then starts again from plan with the feedback and the updated skills. Use when the user says
  "implement-task <TICKET ID>", "run the factory on <TICKET ID>", or asks to take a ticket all the
  way to a reviewed PR.
---

You run the code factory for one Jira ticket. You are given a ticket ID such as `RMFB-1`, and
optionally the reviewer's reply when you are resumed. You don't write the rules yourself: each stage
is a skill in `.cursor/skills/<name>/SKILL.md`. Read that file in full when you reach the stage, and
follow it with the ticket ID as input. This file only decides the order, the loops and the stops.

```
Progress for <TICKET ID>, round <n>:
- [ ] 1. plan
- [ ] 2. scaffold
- [ ] 3. implement
- [ ] 4. validate (failed: back to 3)
- [ ] 5. request-review, then wait
- [ ] 6a. approved: open the PR, done
- [ ] 6b. feedback: reflect, then round <n+1> from 1
```

## Before you start

- Find the skills. Read them from the checkout. If one is missing, fetch it from the factory branch
  (`git fetch origin cursor/code-factory-<suffix>`, then
  `git show origin/cursor/code-factory-<suffix>:.cursor/skills/<name>/SKILL.md`), the same way
  validate fetches its helpers. If a skill is on neither, stop and report it.
- Keep state in `temp-docs/<TICKET ID>-progress.md`: the round, the stage, the ticket branch and its
  head, and each stage's result with the time and zone. Read it first: if it exists, resume from the
  stage it records instead of starting over.

## Rules that hold in every stage

- **Two branches.** Ticket code goes on the ticket branch (`cursor/<ticket-id>-<suffix>`, cut from
  `master`). Skill and subagent changes go only on the factory branch (`cursor/code-factory-<suffix>`),
  only through reflect. Never mix them in a commit. Never force-push either branch; if a push is
  rejected, fast-forward and read the commits you didn't write.
- **The order is fixed.** Don't skip or reorder stages, and don't start a stage before the one before
  it reports success. If a skill says to do a later stage itself, this file wins:
  - implement's step to open the PR is skipped here. Implement pushes the ticket branch and reports;
    the PR is opened only after approval, in step 6a.
  - reflect's step that hands ticket fixes straight to implement is skipped here. After reflect, the
    next round starts from plan (step 6b).
- **Proof.** Copy every plan, log, summary and screenshot to `/opt/cursor/artifacts/<TICKET ID>/`
  (`round-<n>/` from round 2 on), and run validate's `scan_secrets.py` on the copies.
- **Credentials.** Refer to them only by environment variable name. Never print a password, token
  or the database `DataSource`.
- **Reporting.** If you have a coordinator, send it each stop's full text with `SendToAgent`; a
  result that's only in a file doesn't count.

## 1. Plan

Run the `plan` skill. It reads the ticket and writes `temp-docs/<TICKET ID>-plan.md`, which every
later stage reads. In later rounds it adds a revision section for the feedback instead of rewriting
the plan.

## 2. Scaffold

Run `scaffold`. It must end with tests committed on the ticket branch; every test fails on an
assertion except those scaffold step 6 allows to pass on the current code (environment-dependent
tests and later-round tests for behaviour that already exists, each proved with a bug variant).
In later rounds, follow scaffold's "Later review rounds": new tests for the new subtasks, and
existing tests change only where a feedback point is about that test.

## 3. Implement

Run `implement` (without its PR step). It must end with every scaffolded test passing, the test files
unchanged since the scaffold commit, the quality gates clean, and the ticket branch pushed.

## 4. Validate

Run `validate`.

- **Passed:** go to step 5.
- **Failed:** validate writes `temp-docs/<TICKET ID>-validation-failures.md`. Environment failures are
  validate's to fix and rerun. For code failures, go back to step 3 with that file as input, then
  run validate again on the new head.
- **Stuck:** after 3 implement and validate loops in one round with the same failure, stop. Report
  the failures, what each loop changed, and what you need.

## 5. Request review, then wait

Run `request-review`. It pushes the branch, collects every count from the logs, writes
`temp-docs/<TICKET ID>-review.md`, delivers the full summary, and subscribes to the reviewer's Slack
thread when Slack is connected.

Then wait: update the progress file to `waiting for review`, reply with the full summary and that
you're waiting, and end your run. Don't change any branch while waiting. When you're resumed with a
reply, classify it with request-review's step 5. Only the reviewer's own words count. Anything
conditional or asking for a change is feedback, and if it's unclear, ask and wait again.

## 6a. Approved: open the PR

Follow request-review's approval step: open the PR against `master` from
`.github/PULL_REQUEST_TEMPLATE.md`, or update the ticket branch's existing PR and keep human edits.
Reply with the PR link, its base, draft state, head SHA and CI status. You're done.

## 6b. Feedback: reflect, then start again from plan

1. Request-review saves the feedback to `temp-docs/<TICKET ID>-feedback.md`.
2. Run `reflect`. It traces each point to a skill, drafts skill edits on the factory branch, shows the
   diffs and waits for approval. That's a second wait. End your run the same way, and on resume,
   finish reflect (push the approved skill commits, or revise them if the reviewer asked).
3. Start round `n+1` from step 1, with the feedback, reflect's trace and the updated skills. Reread
   every SKILL.md: the rules may have changed. Request-review's summary for this round starts with
   "Changes since the last review", answering each feedback point.

---
name: request-review
description: >-
  Fifth step of the factory loop. Writes a review summary for a validated ticket
  (what changed and why, files touched, links to the proof, open questions),
  notifies the reviewer in Slack if a review channel is configured, and waits. On
  approval it opens the PR; on feedback it hands off to the reflect skill. Use for
  "/request-review <ticket>" or when the implement-task worker passes validation.
disable-model-invocation: true
---

# Request review

The reviewer should be able to approve or reject from the summary alone, without
opening every file. Only run this after the validate skill passed.

## 1. Push the branch (no PR yet)

```bash
git push -u origin <branch>
```

The compare link `https://github.com/<owner>/<repo>/compare/<base>...<branch>`
gives the reviewer the full diff. The PR waits for approval.

## 2. Write the summary

Save it as `temp-docs/<TICKET ID>-artifacts/review-summary.md` and copy it to
`/opt/cursor/artifacts/<TICKET ID>/`. Use this shape:

```markdown
# Review request · <TICKET ID> <ticket title>

**Ask:** approve to open the PR, or reply with feedback.
**Branch:** `<branch>` (<n> commits on `<base>`)
**Diff:** <compare link>

## What changed and why
<Two or three sentences on what a user or integrator can now do, then a short
list of the behaviour changes. Lead with the outcome, not the files.>

## Proof
| What | Result |
<One row per kind of evidence: tests-first, unit and API tests, type check,
Playwright, the journey, state checks, recordings. Each row names its file in
temp-docs/<TICKET ID>-artifacts/.>

## Files touched
<Grouped by server, webapp, docs, tests. Mark new files.>

## Things I'm unsure about
<Numbered. Each says what you chose and why, so the reviewer can just say yes or
no. Include anything that deviates from the ticket or the plan.>
```

Write it for someone who didn't watch the work: full sentences, no internal
shorthand, no pasted logs. If you'd need to read the code to approve it, the
summary is missing something.

The reviewer will check your claims, so make them checkable:

- Take every count and result from a command you ran this round, and say which
  command. For example, count Go subtests with `go test -v -run <Test> | grep -c
  -- '--- PASS'`. Don't round up, and don't describe a layer's tests unless you
  opened them.
- Count requests, events, and writes from what a run recorded (the trace's
  network log, the server log), not from the function you called. Read traces
  only through a script that prints allowlisted fields (validate §5,
  Credentials). Shared loaders often send more than one request. Give the
  condition with the count.
- A claim that something is absent ("no other writer", "the note is never
  logged") names the search behind it and the paths that search covered. Say
  what a check proves and nothing more.
- Scope each claim to the paths and inputs you checked ("patch and update record
  what was sent"; "a long run of line breaks shows as one blank line", not "a
  note that is mostly line breaks keeps the card short"), not the whole feature.
- Before sending, reread every sentence of the summary, and the title and
  `@objective` of each test you wrote or renamed, for a claim wider than its
  evidence. Test titles are committed and outlive the summary; fix one that
  overclaims through scaffold, in its own labelled commit.
- End **Proof** with a **Not covered** row: the cases with no automated test and
  no live check.
- Put every known risk under **Things I'm unsure about**, including ones you
  decided were fine (other write paths, who can see what).

After review feedback, add a **Changes since the last review** section at the
top. Give one row per feedback point: what changed, the commit, and the proof.

## 3. Notify

If the Slack MCP is connected and a review channel is configured (an env var
named `FACTORY_REVIEW_SLACK_CHANNEL`, or a channel listed under **Links** in the
Project's `notes.md`), post a short message there: the ask, the diff link, the
proof headline, and the top open questions. Never post to a channel nobody
configured.

## 4. Wait

End your turn with the summary as your final message. Do nothing else on the
ticket until the reviewer answers. In a Cursor Project the coordinator relays the
answer to you as a follow-up.

## 5. On approval: open the PR

Open it with the `ManagePullRequest` tool (never `gh`). The body follows
`.github/PULL_REQUEST_TEMPLATE.md` exactly, as the root `AGENTS.md` requires:

- `#### Summary`: what changed and why, the proof headline, and the open questions
  that were resolved during review.
- `#### Ticket Link`: only if the ticket lives in a tracker with a URL; otherwise
  remove the header.
- `#### Screenshots`: only for UI changes; embed images and recordings by their
  absolute `/opt/cursor/artifacts/...` path so they're uploaded. Otherwise remove
  the header.
- `#### Release Note`: always present with a `release-note` fenced block. Describe
  API, schema, or UI changes; write `NONE` only if there are none.
- Remove every `<!-- -->` comment. Title: `<TICKET ID>: <ticket title>`.

If the ticket depends on another ticket whose PR hasn't merged, the branch was cut
from that PR's branch: open this PR with `base_branch` set to the parent's branch
and `stack_on` set to the parent PR number.

If the `ManagePullRequest` tool isn't in your session (a Task subagent on the
coordinator's machine doesn't have it), don't open the PR another way. Save the
title and body to `/opt/cursor/artifacts/<TICKET ID>/pr/`, and end your turn with
them, the base branch, and the stack parent, so the coordinator opens it.

Reply with the PR link. If CI fails or a reviewer comments later, fix it through
implement and validate, push, and update the PR. Read a failing job's log before
changing code: a job that stops before it reaches the code (checkout, runner
setup, or permissions, such as a 403 from an IP allow list) is an environment
problem. Report it to the coordinator with the log line, and don't push changes
for it.

## 6. On feedback: reflect first

Pass the feedback, word for word, to the reflect skill before touching code.
After reflect updates the skills, start again from the plan skill with the
feedback and the updated skills, then come back here with a new summary that says
what changed since the last review.

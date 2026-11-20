---
name: reflect
description: >-
  Sixth step of the factory loop. Takes review feedback on a ticket, traces each
  point to the skill that caused it (plan, scaffold, implement, validate, or
  request-review), edits those SKILL.md files with general rules, and shows the
  diffs before any code changes. Use for "/reflect <ticket>" or when
  request-review receives feedback.
disable-model-invocation: true
---

# Reflect

Turn review feedback into better skills before fixing any code, so the next
ticket doesn't repeat the mistake. Don't change code in this step.

## 1. Save the feedback

Write the feedback word for word to
`temp-docs/<TICKET ID>-artifacts/review-feedback-<n>.md`, where `<n>` is the
review round, and note who gave it.

## 2. Check each point

Reviewers can be wrong, and agent reviewers can be wrong with confidence. Before
acting on a point, confirm it: read the code it names, run the case it describes,
or break the code a test claims to guard and see whether the test notices. Write
what you checked under the point. If a point doesn't hold up, answer it with the
evidence and change nothing for it.

## 3. Trace each point to a skill

Ask which step should have caught it:

| The problem | Skill |
|---|---|
| A case, role, writer, or downstream effect nobody considered | plan |
| A test that is missing, can't fail, or is flaky | scaffold |
| Code that is wrong, or docs that don't match the code | implement |
| Something a check or the running app would have shown | validate |
| A summary that overstated, left something out, or was hard to approve | request-review |

One point can trace to two skills. For example, a test that can't fail is a
scaffold miss (how it was written) and a validate miss (nobody proved it could
fail).

## 4. Write general rules

Snapshot the skills first:

```bash
SNAPSHOT=/tmp/skills-before-reflect-<TICKET ID>-<n>
mkdir "$SNAPSHOT" && cp -r .cursor/skills/. "$SNAPSHOT"/
```

If `mkdir` fails with "File exists", stop and find out which run made that
snapshot; never copy into it. Every ticket on the machine shares `/tmp`, so name
any scratch path there by ticket and round.

Then edit the SKILL.md for each point. A good rule:

- Would help on a different ticket in a different part of the product. If it
  only makes sense for this ticket, rewrite it.
- Says what to do, not what went wrong. Use this ticket only as an example.
- Sits where the step reads it at the moment it matters, next to related rules.
  Sharpen an existing rule before adding a new one.
- Replaces wrong advice outright instead of adding a caveat next to it.

If a skill already had the rule and it was skipped, don't add another copy. Make
the existing rule harder to miss, for example by moving it into a checklist or a
command.

## 5. Show the diffs

```bash
diff -ru -x mattermost-local-demo -x matty-read-issue-thread -x 'react-router-*' -x solve-ticket \
  /tmp/skills-before-reflect-<TICKET ID>-<n> .cursor/skills > temp-docs/<TICKET ID>-artifacts/reflect-<n>.diff
```

The `-x` flags leave out the skills that aren't part of the factory loop. If you
edited one of them, drop its flag.

Reply with one line per feedback point (point, skill, rule) followed by the diff,
before any code changes. Then start again from the plan skill with the feedback
and the updated skills. The next review summary links `reflect-<n>.diff` so the
reviewer sees how the factory changed as well as the code.

Cloud agents only see skills that are in the repo. Commit skill changes on their
own (`Factory: reflect on <TICKET ID> review round <n>`) and get them merged
separately from the ticket's PR.

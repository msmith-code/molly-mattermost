# Demo: a ticket through the factory, end to end

A script for showing a customer how a Cursor Project hands a ticket to a worker
agent, how the worker builds and verifies it, and how review feedback loops back
until there's a pull request a person can review. It uses the time-off epic in
`backlog/PTO.md`, which is close to what an HR, payroll, and PTO product ships.

Two tickets have already been through the loop:

- [#75](https://github.com/flylo-air/ria-mattermost/pull/75), PTO-1: the
  time-off API (server). Three review rounds.
- [#77](https://github.com/flylo-air/ria-mattermost/pull/77), PTO-2: "Out of
  office" on the profile card (webapp), stacked on #75. Four review rounds. This
  is the finished example to walk through.

[#76](https://github.com/flylo-air/ria-mattermost/pull/76) holds the factory
itself, with one commit per review round showing what reflect changed.

Every review so far was by a reviewer agent, plus Cursor Bugbot on GitHub. No
person has reviewed #75 or #77.

## What they asked to see, and where it is

| Ask | Where to show it |
|-----|------------------|
| The coordinator hands a ticket to a worker | The Project chat and notes.md, with the one-ticket prompt from `README.md` |
| The worker builds it | The worker's transcript: the plan file, and failing tests committed before the code in each round |
| The user experience is tested before the PR | #77's Screenshots: the recorded walkthrough and Playwright screenshots |
| Iteration on failures | #77's "How it was built and reviewed", and `validation-summary.md` in the worker's results |
| Verification and agent history | #77's Proof, Not covered, and open questions; the agent links and Bugbot's summary at the end of the PR; #76's commits |

## Before the call

1. Merge #76 to `master`. Cloud agents only see skills and agents that are in
   the repo, so a worker started before the merge runs without the factory.
   Leave #75 and #77 open: PTO-3 depends only on PTO-1, so its worker stacks on
   #75, and #77 stays the finished example.
2. Add the secrets from `README.md` (Set up the Project, step 2) in the Cloud
   Agents dashboard, and check that the environment's latest build succeeded.
3. Decide what to say about CI. No GitHub Actions job has run against the code
   on these PRs, because the org's IP allow list blocks GitHub-hosted runners.
   14 of the 15 failing checks stop at checkout (`The repository owner has an
   IP allow list enabled ... 403`); the 15th, #75's Server CI Report, gets the
   same allow-list error downloading test artifacts. Bugbot is the only GitHub
   check that reviewed the code. To
   get real CI, an org admin has to move the workflows to self-hosted runners or
   to larger GitHub-hosted runners whose static IP ranges are on the allow list
   ([GitHub's docs](https://docs.github.com/en/enterprise-cloud@latest/admin/configuring-settings/hardening-security-for-your-enterprise/restricting-network-traffic-to-your-enterprise-with-an-ip-allow-list#using-github-actions-with-an-ip-allow-list)).
   Otherwise, say so up front.
4. Create the Project and paste the notes.md prompt (README steps 4 and 5).
5. Start PTO-3 with the one-ticket prompt early enough that it's waiting at
   review when the call starts. PTO-2 took just under five hours from handoff to
   approval (4:35 to 9:26 PM PST on Nov 19), across four review rounds.
6. Optional, to click through the feature live: run a dev server on #77's
   branch, then, from a checkout with the factory merged, run
   `python3 .cursor/factory/demo/seed_time_off_demo.py` (set `MMCTL` if mmctl
   isn't in that checkout's `server/bin/`). Sign in as `casey.morgan` with the
   password from the file it names, open Town Square, and click Alex, Blake, and
   Drew. The data works for a viewer in any time zone.

## Run of show

1. **The factory.** Open `README.md`: six skills, one worker agent, and a
   backlog, all plain files in the repo. The coordinator is the Project chat.
2. **The handoff.** In the Project chat, show the PTO-3 worker and its entry in
   notes.md. To start one live instead, use the one-ticket prompt on PTO-4.
3. **The build.** Open the worker. Show the plan file, the commit of failing
   tests that comes before the code, and the validate log.
4. **The result.** Walk through #77 from the top: what it shows and when, the QA
   steps, then Proof (tests failed first, Jest, Playwright in two time zones,
   32 deliberately broken versions of the code that the tests caught, request
   counts), the walkthrough video, Not covered, and the open questions for
   product.
5. **Iteration on failures.** Two kinds happened on PTO-2:
   - Validate: the first Playwright run failed because the app had already
     loaded the backup user before the card opened, so the test's setup was
     wrong. The worker fixed the setup in its own test-only commit, changed no
     assertion, and showed the fixed tests still fail without the feature.
   - Review: round 3 asked for changes because a test title and the summary
     claimed more than the code does. Round 4 approved the fix.
6. **The loop gets better.** Open #76's commits named `Factory: reflect on
   PTO-2 review round <n>`. Each review point became a general rule in a skill,
   so PTO-3's worker starts with it. Good one to open: the validate rule to
   deactivate only users your own runs created, which came from a real mistake.
7. **What a person still does.** Review and merge, answer the open questions,
   and decide how much review the loop needs over time.

## Rough edges to mention

Say these plainly. Most of them led to a new rule in the skills.

- The reviewers were agents. The coordinator chose which points to act on.
- CI is red on every PR for the IP allow list reason above, not because of
  the code. The worker's own runs (Jest, Playwright, lint, type checks) are the
  test evidence, and request-review now tells workers to report checks that
  fail before reaching the code instead of changing code for them.
- An exploratory script printed two throwaway test users' session cookies into
  the worker's own tool output, not into a file or the PR. Those users were
  deactivated, and validate now reads traces only through a script that prints
  allowlisted fields and redacts them.
- To get under the dev server's 250-user limit, a cleanup deactivated 107
  throwaway test users, 20 of them from PTO-1's earlier runs. Validate now
  deactivates only users the worker's own runs created.
- The round 3 reviewer's session couldn't be resumed, so a fresh reviewer agent
  did round 4.
- PTO-2's worker ran as a subagent on the coordinator's machine, without
  computer use or the PR tool, so the coordinator recorded the walkthrough and
  opened the PR. Workers started as cloud agents, as the README's prompts do,
  have both, as the coordinator did. The skills now say what to hand back when
  a worker doesn't.

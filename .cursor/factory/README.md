# Code factory

A loop that takes one ticket at a time from its description to a reviewed pull
request, and gets better every time a reviewer pushes back. It follows the code
factory guide: six skills, one worker agent, and a Cursor Project whose
coordinator hands tickets to workers and relays reviews.

| Piece | Where | What it does |
|-------|-------|--------------|
| plan | `.cursor/skills/plan/` | Reads the ticket and writes `temp-docs/<TICKET ID>-plan.md`. `repo-map.md` says where things live in this monorepo. |
| scaffold | `.cursor/skills/scaffold/` | Writes failing unit and end-to-end tests and proves they fail on assertions. |
| implement | `.cursor/skills/implement/` | Makes those tests pass without editing them. |
| validate | `.cursor/skills/validate/` | Runs the suites and linters, then uses the running app the way a person would and saves the proof to `temp-docs/<TICKET ID>-artifacts/`. Any failure goes back to implement. |
| request-review | `.cursor/skills/request-review/` | Pushes the branch, writes the review summary, and waits. Opens the PR on approval. |
| reflect | `.cursor/skills/reflect/` | Traces each review point to the skill that should have caught it and adds a general rule there. |
| implement-task | `.cursor/agents/implement-task.md` | The worker. Runs the skills in order and loops on failures and feedback. |
| backlog | `.cursor/factory/backlog/` | Tickets for when Jira isn't connected. `PTO.md` is a time-off epic used to exercise the loop. |
| demo | `.cursor/factory/DEMO.md`, `.cursor/factory/demo/` | A script for showing the loop to a customer, and a seeder for the time-off demo data. |

`temp-docs/` is git-ignored because plans, logs, and proof are working files.
The worker copies what a reviewer needs to `/opt/cursor/artifacts/<TICKET ID>/`,
so it shows up in the agent's results and can be embedded in the PR.

## Set up the Project

1. Merge the factory folder, skills, and agent to `master`. Cloud agents only see
   skills and agents that are in the repo.
2. In the Cloud Agents dashboard, use this repo's environment
   (`.cursor/environment.json`, which starts Docker for Postgres and Redis) and
   add these secrets. Skills refer to them by name only:
   - `PW_ADMIN_USERNAME` and `PW_ADMIN_PASSWORD`: the admin that Playwright and
     the journey scripts sign in as.
   - `TEST_USER_PASSWORD` (optional): only when a journey needs a fixed password.
     Otherwise passwords for throwaway users are generated at runtime.
   - `FACTORY_REVIEW_SLACK_CHANNEL` (optional): where request-review posts
     review requests, when Slack is connected.

   Locally, keep the same names in a `.env` file that is never committed.
3. Connect Jira (the Atlassian MCP) if tickets live there. Without it, workers
   read `.cursor/factory/backlog/<TICKET ID>.md`.
4. In Cursor, open Projects, press +, choose the environment, and pick a model
   for the coordinator.
5. Paste this into the Project chat:

   > Keep notes.md up to date as we work. Use these sections: Goal, PRs, Open,
   > Next, Drafts, Done, Links, Research. Update it whenever a worker starts,
   > opens a PR or finishes.

   Under **Links**, add the base branch if it isn't `master` and the Slack
   review channel if there is one.

## Run it

Run one ticket:

> Start a worker in our cloud agent environment that uses the implement-task
> subagent on PTO-3. Subscribe to the PR it opens. When CI fails or a reviewer
> comments, send the worker back to fix it. Record the PR in notes.md.

Run a whole epic:

> Pull every ticket in epic PTO from .cursor/factory/backlog/. Order them by
> dependencies and list them under Next in notes.md. Start one worker per ticket
> that has no open dependencies, each using the implement-task subagent.
> Subscribe to every PR they open. When a PR merges, unsubscribe, move the ticket
> to Done and start the next one.

For a Jira epic, replace the first sentence with "Pull every ticket in Jira epic
<EPIC ID>."

Keep up with Jira:

> Every weekday at 9am, check Jira project <PROJECT KEY> for new or changed
> tickets, epics and docs, and update notes.md with anything new.

## What a run looks like

1. The worker plans, scaffolds, implements, and validates, committing as it goes.
   Every validate failure is logged under "Validate iterations" in
   `validation-summary.md` and goes back to implement, or to scaffold when the
   test itself was wrong. After five attempts that end in the same failure, the
   worker stops and reports the blocker instead of looping.
2. At request-review the worker pushes the branch and ends its turn with the
   review summary. The coordinator shows it to you, or to a reviewer agent you
   name. The summary says who reviewed and what wasn't covered.
3. You answer in the Project chat:
   - "Approve" opens the PR. If the ticket depends on a PR that hasn't merged,
     the new PR is stacked on it. A worker without the PR tool hands back the
     title and body, and the coordinator opens it.
   - Feedback runs reflect. You get the skill diff first; then the loop starts
     again from plan and comes back with a "Changes since the last review"
     section.
4. Reflect's skill edits are committed on their own
   (`Factory: reflect on <TICKET ID> review round <n>`) and merged separately
   from the ticket's PR, so the next worker starts with them.

`git log -- .cursor/skills` shows how the skills got here: after the first
skills, one commit for each review round on PTO-1 and PTO-2, two for rules
validate found during PTO-1's rounds 2 and 3, and three for what the
coordinator saw at the end of PTO-2 (a reviewer's wording note, workers without
computer use or the PR tool, and CI that fails before it reaches the code).

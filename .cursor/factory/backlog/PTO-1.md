# PTO-1 · Time-off API: schedule and clear a person's time off

Type: Story · Epic: [PTO](PTO.md) · Depends on: — · Size: M

## Story

As an employee, I want to record when I'll be out and who is covering for me, so
my teammates know before they message me. As an HR admin, I want to record that
for an employee who couldn't do it themselves.

## Acceptance criteria

1. `PUT /api/v4/users/{user_id}/time_off` saves a time-off window and returns
   `200` with the saved object:
   `{"start_date": "YYYY-MM-DD", "end_date": "YYYY-MM-DD", "backup_user_id": "", "note": ""}`.
   Saving again replaces the previous window.
2. The window is stored on the user as JSON in `props.timeOff`, so teammates see it
   on the user object (`GET /api/v4/users/{user_id}`, the `user_updated` websocket
   event) without a new endpoint.
3. `DELETE /api/v4/users/{user_id}/time_off` clears it and returns `200`
   `{"status": "OK"}`. Clearing when nothing is set also returns `200`.
4. The API rejects invalid windows with `400` and a specific error:
   - `start_date` or `end_date` missing, not `YYYY-MM-DD`, or not a real calendar
     date (for example `2026-02-30`).
   - `end_date` before `start_date`.
   - A window longer than 365 days (inclusive count).
   - A window that is already over everywhere: `end_date` earlier than yesterday
     in UTC. (Using yesterday keeps a person in UTC-12 able to set time off that
     ends "today" for them.)
   - `note` longer than 100 characters after trimming whitespace.
   - `backup_user_id` that doesn't exist, is deactivated, is a bot, or is the same
     person.
5. People can manage their own time off. Managing someone else's requires the
   `edit_other_users` permission (system admins have it); everyone else gets `403`.
   An admin targeting a user id that doesn't exist gets `404`.
6. The Go client (`server/public/model/client4.go`) and the webapp client
   (`webapp/platform/client/src/client4.ts`) expose set and remove calls, and the
   `TimeOff` type is exported from `@mattermost/types/users`.
7. `webapp/channels/src/utils/time_off.ts` provides the shared helpers the UI
   tickets will use:
   - `getUserTimeOff(user)` returns the parsed window, or `undefined` when missing or
     malformed (never throws).
   - `getLocalDateString(now, timeZone)` returns the `YYYY-MM-DD` date for that
     instant in that IANA timezone.
   - `isTimeOffActive(timeOff, today)` is true when `today` is within the window,
     inclusive on both ends.
   - `formatTimeOffDate(date, locale, today)` formats `2026-12-28` as `Mon, Dec 28`
     for `en`, adding the year only when it differs from `today`'s year, and never
     shifts the day because of the viewer's timezone.
8. Both endpoints are documented in `api/v4/source/users.yaml`.

## Journey to validate

There is no UI in this ticket, so validate it the way an integrator would, against
the running server with real sessions:

1. As regular user A, set your own time off (next Monday through Friday) with
   regular user B as backup → `200`. `GET /api/v4/users/{A}` shows `props.timeOff`.
2. As regular user C, `GET /api/v4/users/{A}` → C sees the same window.
3. As C, try to set A's time off → `403`.
4. As a system admin, set A's time off on A's behalf → `200`.
5. Send each invalid case from criterion 4 → `400` with distinct error ids.
6. As A, clear the time off → `200`, and the user object no longer has
   `props.timeOff`.

## Out of scope

- Any UI (PTO-2, PTO-3, PTO-4).
- Automatic replies (PTO-5).
- Cleaning up windows after they end. Readers decide "active" from the dates.
- Approval workflows or PTO balances.

## Notes for engineering

- Custom status already follows this shape: JSON in user props
  (`model.UserPropsKeyCustomStatus`), `PUT`/`DELETE /users/{user_id}/status/custom`
  in `server/channels/api4/status.go`, app methods in `server/channels/app/status.go`.
  Mirroring it keeps the change small and familiar to reviewers.
- `App.SessionHasPermissionToUser` already implements "self or `edit_other_users`".

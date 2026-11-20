# Epic PTO · Time off awareness

Justworks customers already track paid time off in Justworks. The gap is the moment
someone tries to reach a person who is out: they find out only after they've waited
for a reply. This epic brings time off into Mattermost so teammates can see who is
out, until when, and who is covering, before they send the message.

## Outcome

- Anyone can record a time-off window (dates, optional backup, optional note) for
  themselves; HR admins can do it on someone's behalf.
- Teammates see that someone is out wherever they would contact them: the profile
  card, the direct-message composer, and automatic replies.

## Tickets

| Ticket | Summary | Depends on | Size |
|--------|---------|------------|------|
| [PTO-1](PTO-1.md) | Time-off API: schedule and clear a person's time off | — | M |
| [PTO-2](PTO-2.md) | Show "Out of office" on the profile card | PTO-1 | S |
| [PTO-3](PTO-3.md) | Warn before messaging someone who is out | PTO-1 | S |
| [PTO-4](PTO-4.md) | Set and clear time off from the account menu | PTO-1 | M |
| [PTO-5](PTO-5.md) | Automatic reply while someone is out | PTO-1 | S |

PTO-2 through PTO-5 only depend on PTO-1, so once PTO-1 is merged they can be
built in parallel by separate workers.

## Shared contract (defined by PTO-1)

Time off is stored on the user as JSON under `props.timeOff`, so every client that
already receives user objects (REST and the `user_updated` websocket event) gets it
without extra requests:

```json
{
  "start_date": "2026-12-21",
  "end_date": "2026-12-28",
  "backup_user_id": "<user id or empty>",
  "note": "Family trip"
}
```

- Dates are calendar dates (`YYYY-MM-DD`), inclusive on both ends, with no time or
  timezone. "Out today" means the viewer's local date is between `start_date` and
  `end_date`.
- The webapp reads it only through the helpers in `webapp/channels/src/utils/time_off.ts`
  added by PTO-1 (`getUserTimeOff`, `getLocalDateString`, `isTimeOffActive`,
  `formatTimeOffDate`), so every surface agrees on what "out today" means. The
  server's equivalent is `user.GetTimeOff().IsActiveOn(date)`, which is false
  when the user has no time off.
- Clients set and clear `props.timeOff` only through the PTO-1 endpoints.
  Creating a user ignores it; generic user updates, patches, and converting a
  bot to a user keep the stored value; converting a user to a bot clears it.
  Server plugins and shared channel sync can still write it without the
  endpoints' checks, so readers treat a malformed window as none.
  `getUserTimeOff`, `isTimeOffActive`, and `IsActiveOn` already do.
  `formatTimeOffDate` doesn't check its input, so pass it only dates that came
  from `getUserTimeOff`.
- The note is at most 100 Unicode code points after trimming, and it's visible to
  everyone who can see the user.
- Bots can't have time off. A backup must be an active, non-bot user that the
  person setting the time off can see.

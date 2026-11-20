# PTO-2 · Show "Out of office" on the profile card

Type: Story · Epic: [PTO](PTO.md) · Depends on: [PTO-1](PTO-1.md) · Size: S

## Story

As a teammate, when I open someone's profile card, I want to see that they're out
of office, until when, and who's covering, so I can go straight to the right person.

## Acceptance criteria

1. When the person's time off is active for the viewer today, the profile popover
   shows an "Out of office" section with:
   - `Until Mon, Dec 28` (the end date, formatted with `formatTimeOffDate` in the
     viewer's locale);
   - `Backup: @username` when a backup is set and that user can be loaded;
   - the note, when present.
2. "Active today" means `isTimeOffActive(timeOff, today)` where `today` is
   `getLocalDateString(now, viewerTimezone)`. The section is hidden when time off is
   missing, malformed, or entirely in the future or past.
3. If the backup isn't already loaded in the store, it is fetched; until it loads, or
   if it can't be loaded, the backup line is omitted rather than showing a raw id.
4. It works when viewing your own profile card too.
5. The section is announced by screen readers as a group labelled "Out of office"
   and is visually consistent with the existing popover rows (timezone, custom
   status).

## Journey to validate

1. With the API from PTO-1, give user A active time off (today through next
   Friday) with backup B and the note `Family trip`.
2. Sign in as user C, open a channel where A has posted, and click A's name.
3. The profile card shows "Out of office", "Until <end date>", "Backup: @B" and
   "Family trip".
4. Open the profile card of a user without time off: no "Out of office" section.
5. Change A's window to start next month: the section disappears.

## Out of scope

- Setting time off from the UI (PTO-4).
- The composer warning (PTO-3).

## Notes for engineering

- The popover lives in `webapp/channels/src/components/profile_popover/`; the
  timezone and custom status rows are the closest existing patterns.
- Use the PTO-1 helpers instead of parsing `props.timeOff` directly.

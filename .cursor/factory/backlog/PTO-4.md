# PTO-4 · Set and clear time off from the account menu

Type: Story · Epic: [PTO](PTO.md) · Depends on: [PTO-1](PTO-1.md) · Size: M

## Story

As an employee, I want to set my time off from my avatar menu in a few seconds, and
clear it if my plans change, without asking an admin.

## Acceptance criteria

1. The account menu (avatar, top right) has a "Set time off" item. When time off is
   set, the item reads "Out of office" with the secondary line "Until Mon, Dec 28"
   and offers "Clear time off".
2. "Set time off" opens a modal with: start date, end date, backup (search people on
   the current team; optional), and note (optional, 100 characters with a counter).
   Helper text under the note says it's visible to everyone who can see your
   profile. When time off is already set, the modal opens pre-filled for editing.
3. Client-side validation matches the API: both dates required, end on or after
   start, at most 365 days counting both ends, note at most 100 characters after
   trimming. Count characters the way the server does, in Unicode code points
   (`[...note.trim()].length`, not `note.length`), so an emoji counts as one. Save
   stays disabled until the form is valid, and each problem is explained next to
   its field.
4. Save calls `PUT /api/v4/users/me/time_off` (via the PTO-1 client). If the server
   rejects it, the server's message is shown in the modal and the modal stays open.
5. "Clear time off" calls `DELETE /api/v4/users/me/time_off` and the menu returns to
   "Set time off" without a reload.
6. The modal is keyboard accessible: focus starts in the first field, Escape closes
   it, and every control has a label.

## Journey to validate

1. Sign in as user A, open the account menu, choose "Set time off".
2. Pick next Monday to next Friday, choose B as backup, type `Family trip`, save.
3. The account menu now shows "Out of office · Until <Friday>".
   `GET /api/v4/users/me` shows the same window in `props.timeOff`.
4. Reopen the modal: it's pre-filled. Set the end date before the start date:
   Save is disabled and the end date field explains why.
5. Choose "Clear time off": the menu shows "Set time off" again and
   `props.timeOff` is gone.

## Out of scope

- Showing time off to other people (PTO-2, PTO-3).
- Setting time off for someone else from the System Console.

## Notes for engineering

- Account menu: `webapp/channels/src/components/user_account_menu/`.
- The custom status modal (`components/custom_status/custom_status_modal.tsx`) and
  the DND custom time picker are the closest modal patterns.

# PTO-3 · Warn before messaging someone who is out

Type: Story · Epic: [PTO](PTO.md) · Depends on: [PTO-1](PTO-1.md) · Size: S

## Story

As someone about to send a direct message, I want to know the person is out of
office and who's covering before I hit send, so urgent things go to someone who
can act on them.

## Acceptance criteria

1. In a direct message with a person whose time off is active for the viewer today,
   a notice appears above the message box:
   `Alex Rivera is out of office until Mon, Dec 28. Backup: @jordan`
   (the backup sentence only when a backup is set and can be loaded).
2. "Active today" uses the PTO-1 helpers (`getUserTimeOff`, `getLocalDateString`
   with the viewer's timezone, `isTimeOffActive`). Missing, malformed, past, or
   future windows show nothing.
3. No notice in your own self-DM, in DMs with bots, or in group messages and
   channels.
4. When the person is both out of office and set to Do Not Disturb, only the
   out-of-office notice is shown (it's the more useful one).
5. The notice updates without a reload when the person's time off changes (the
   `user_updated` websocket event already updates the user in the store).
6. Sending a message still works normally; the notice never blocks sending.

## Journey to validate

1. Give user A active time off with backup B via the PTO-1 API.
2. Sign in as user C and open the DM with A: the notice shows A's name, end date
   and `@B`.
3. Send "Are you around?": the message posts normally.
4. Clear A's time off via the API while C keeps the DM open: the notice
   disappears without a reload.
5. Open the DM with B (no time off): no notice.

## Out of scope

- Automatic replies (PTO-5).
- Warnings for @mentions in channels.

## Notes for engineering

- The Do Not Disturb notice in
  `webapp/channels/src/components/advanced_text_editor/do_not_disturb_warning.tsx`,
  wired through `use_post_box_indicator.tsx`, is the pattern to follow.

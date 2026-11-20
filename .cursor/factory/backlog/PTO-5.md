# PTO-5 · Automatic reply while someone is out

Type: Story · Epic: [PTO](PTO.md) · Depends on: [PTO-1](PTO-1.md) · Size: S

## Story

As someone who sent a direct message to a person who is out, I want an immediate
reply telling me when they're back and who to contact instead, even if I never
looked at their profile.

## Acceptance criteria

1. When a person sends a direct message to someone whose time off is active, the
   server posts an automatic reply in that DM, as the person who is out, threaded
   under the message:
   `I'm out of office until Mon, Dec 28. For anything urgent, contact @jordan.`
   (the second sentence only when a backup is set and still active).
2. "Active" is evaluated on the recipient's local date, using the recipient's
   timezone setting (automatic or manual), falling back to UTC when none is set.
3. At most one time-off reply per DM channel per recipient-local day, reusing the
   existing "already responded today" check for auto-responder posts.
4. Works whether or not the experimental "Automatic replies" setting is enabled.
   When a user has both the experimental auto-responder message and active time
   off, only the time-off reply is sent.
5. No reply for messages from bots, for automatic replies themselves (no loops),
   or in group messages and channels.
6. The reply uses the existing `system_auto_responder` post type so clients render
   it like today's automatic replies.

## Journey to validate

1. Give user A active time off with backup B via the PTO-1 API.
2. As user C, send A a DM: an automatic reply from A appears in the thread with the
   end date and `@B`.
3. Send a second DM the same day: no second automatic reply.
4. Clear A's time off and send another DM: no automatic reply.
5. Confirm via `GET /api/v4/channels/{dm}/posts` that the reply has type
   `system_auto_responder` and `root_id` set to C's message.

## Out of scope

- Any webapp changes.
- Email or push notification changes.

## Notes for engineering

- `server/channels/app/auto_responder.go` and its call site in
  `server/channels/app/post.go` are where automatic replies happen today.
- Decide "active" with `user.GetTimeOff().IsActiveOn(date)` from PTO-1, where
  `date` is the recipient's local `YYYY-MM-DD` date. Don't compare dates by hand.

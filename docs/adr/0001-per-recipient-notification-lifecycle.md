# Keep notification state separate from shared work state

Leave notifications are sent to several authorized reviewers, while a single decision resolves the shared leave request. We chose a durable in-app inbox with read state per recipient, separate from request status: opening affects only that person's unread count, and if another reviewer resolves the request, unopened entries remain unread as resolved history. This preserves each reviewer’s awareness without keeping completed work in the action queue.

## Consequences

- Each notification needs a recipient and an independent read state, and must link to the underlying leave request.
- Resolving a request updates all related inbox entries with the decision and reviewer but does not mark them read or delete them.
- The employee who submitted the request also receives an in-app notification when it is decided.

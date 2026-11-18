# Product UX direction

## Agreed product priorities

- Optimize the first redesign for company admins (owners and HR admins). Give employees a distinct self-service experience; redesign that home after the admin home.
- Make the admin home a place to finish pending work. Start with leave approvals and add other actionable work types later.
- People records and company docs are deliberate, lower-frequency areas. Keep them easy to reach without giving them the same prominence as recurring work.
- Payments and Expenses are the next admin areas to improve after the leave workflow.
- Core admin workflows should work fully on a phone. The rest of the product should remain usable there too.

## Admin home

1. **Leave to review** comes first. Each item shows the employee, dates, leave type, working-day duration, and reason. Let an authorized admin approve or decline from the home card. Keep the request in the queue until one reviewer decides it.
2. **Finance snapshot** follows the leave queue. Show monthly payment and expense summaries with direct links or add actions. Keep INR and USD totals separate; never add different currencies into one figure.
3. Keep People and Docs available as secondary shortcuts. Do not make rare setup and reference work compete with pending decisions.

The leave list already sorts pending work by start date. Keeping the soonest leave first is a practical initial ordering; review age can be added as a tie-breaker if needed.

## Notifications and leave decisions

- Add a persistent in-app bell and inbox. Do not send email or push notifications in this phase.
- Notify every admin who can review leave when an employee submits a request. The first authorized reviewer to approve or decline resolves the shared request.
- Track read state per recipient, separately from request status. Opening a notification marks only that recipient's entry read; it does not remove the request from the home queue.
- After another reviewer decides a request, keep each recipient's notification in their inbox. Unopened entries stay unread and show who approved or declined it. Resolved work leaves every admin's action queue.
- Opening a notification goes to a focused view of that request. Show the same review context and decision controls while pending; show the final outcome after resolution.
- Notify the employee in-app when their request is decided and link to their request.
- Require a decision note when declining. Store it for admins and keep it private by default; allow the reviewer to share it with the employee.
- While the app is open, update the inbox within about a minute and refresh when the user returns to the app.

## Finance navigation and workflow

- Make Payments and Expenses separate, permission-aware destinations grouped under Finance. The current UI places them in tabs on one page, but their permissions are separate; an admin with Expenses access must have a visible route to it.
- Treat Payments as records of planned or completed payments, not payroll calculation or disbursement. Cover recurring salary records and one-off payments.
- Treat Expenses as an admin-entered company cost log, optionally linked to an employee. Employee-submitted reimbursement claims are outside the agreed scope.
- On phones, use Home, Leave, Payments, and Expenses as the primary tabs when the user's permissions allow them. Keep People and Docs under More.

For recurring salary records, a practical interaction to prototype is starting a new pay period by copying the previous period's entries, then reviewing and adjusting them before scheduling or marking them paid. This is a recommendation, not a settled requirement; the existing product creates payment records individually.

## Delivery order

1. Make the admin shell, home, leave review cards, and focused leave view work well on desktop and phone.
2. Add the in-app inbox and per-recipient notification lifecycle, including employee decision notifications and private-by-default decision notes.
3. Separate Payments and Expenses navigation, then improve recurring payment entry and expense review.
4. Redesign the employee self-service home after the admin workflow is clear.

## Current product gaps confirmed in code

- The dashboard has counts, recently added people, and feature links, but no actionable queue.
- Leave approval actions exist in the leave table, but there is no focused request view or decision note.
- The app has transient toasts, not a persistent notification inbox.
- Expenses have a working UI tab under Finance, but there is no standalone navigation entry and the permission is separate from Payments.
- Payment records support draft, scheduled, paid, and void states. They are entered one at a time; the product does not run payroll.
- Mobile navigation currently promotes People and Docs ahead of Finance and hides Finance under More.

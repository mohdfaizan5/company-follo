# CompanyFollo

CompanyFollo is a small-company HR workspace for managing people, workplace records, leave, and company information.

## Language

**Admin**:
An owner or HR admin who manages company-wide people and HR work.
_Avoid_: Manager when referring to workspace access; Admin includes two distinct roles.

**Owner**:
The workspace role with full company access and control over access settings.

**HR admin**:
A workspace role that manages HR work within the permissions granted by the owner.

**Employee**:
A person who uses CompanyFollo for their own profile and employee-facing workplace information.
_Avoid_: Admin when referring to an employee account.

**Leave request**:
A request for time away or work-from-home that an admin can review and decide.
_Avoid_: Leave record when its status is pending; recorded leave is entered by an admin as history.

**Notification**:
An in-app message to a workspace member about a leave request that needs review or a decision that affects them.
_Avoid_: Task; reading a notification does not resolve the work it describes.

**Decision note**:
An admin's required explanation for declining a leave request, private by default and shareable with the employee at the admin's discretion.
_Avoid_: Decline reason when it implies the employee can always see the note.

**Payment record**:
A record of money paid or planned for an employee, such as salary, stipend, bonus, or reimbursement.
_Avoid_: Payroll run; CompanyFollo records payments but does not calculate or disburse payroll.

**Expense record**:
A company cost entered by an admin, optionally linked to an employee.
_Avoid_: Expense claim or reimbursement request; employees do not submit expense claims in the current product.

## Relationships

- An **Admin** is either an **Owner** or an **HR admin**.
- An **Employee** has an employment record in a company workspace.
- A **Leave request** belongs to an employee's employment and has a status that can be pending, approved, or declined.
- A pending **Leave request** produces a **Notification** for each admin authorized to review it; a decision produces a **Notification** for the employee who requested it.
- A **Notification** has a read state for its recipient, separate from the request's decision status. It remains in the inbox after the request is decided, including for reviewers who have not opened it.
- A declined **Leave request** has a **Decision note** visible to admins; the note is private unless the reviewing admin chooses to share it with the employee.
- A **Payment record** belongs to an employee's employment.
- An **Expense record** belongs to a company and may optionally be linked to an employee's employment.

## Example dialogue

> **Dev:** "Does opening a leave notification finish the request?"
> **Product owner:** "No. It marks that admin's inbox entry read; the request stays in the action queue until approved or declined. A decline needs an admin note, which the reviewer can choose to share with the employee."

## Flagged ambiguities

- “Admin” can mean owner or HR admin; the two roles differ in access and must remain distinct when describing permissions.

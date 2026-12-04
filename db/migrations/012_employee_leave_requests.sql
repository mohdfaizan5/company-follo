-- Employee leave requests: "Leave" or "Work from home", one paid day per month, shareable discussion.

-- Marks the policy that employee requests are filed under, so they never pick one of HR's leave types.
ALTER TABLE leave_policies ADD COLUMN IF NOT EXISTS system_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS leave_policies_system_key_idx
  ON leave_policies (company_id, system_key) WHERE system_key IS NOT NULL;

-- One submission can become several rows (a paid day plus unpaid days); they share a group id.
ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS request_group_id UUID;
-- What the employee told us: { "sick": boolean } or { "wfh": { ...answers } }.
ALTER TABLE leave_requests ADD COLUMN IF NOT EXISTS details JSONB;
CREATE INDEX IF NOT EXISTS leave_requests_group_idx
  ON leave_requests (request_group_id) WHERE request_group_id IS NOT NULL;

-- request_id is the group id of a request, or the row id for leave without a group.
CREATE TABLE IF NOT EXISTS leave_request_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  request_id UUID NOT NULL,
  author_membership_id UUID REFERENCES organization_memberships(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS leave_request_comments_request_idx
  ON leave_request_comments (request_id, created_at);

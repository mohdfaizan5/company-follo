-- Per-member limits on top of the role rules in company_role_permissions.
-- An empty object means "no extra limits", so every existing member keeps today's access.
-- Keys (all optional):
--   finance:  false -> no payroll or expenses, whatever the role rules say
--   sensitive: false -> no address, notes, documents or pay history on a person
--   activity: 'own' -> only the activity entries this member wrote
ALTER TABLE organization_memberships
  ADD COLUMN IF NOT EXISTS access_limits JSONB NOT NULL DEFAULT '{}'::jsonb;

-- The invitation carries the limits until it is accepted, then they move onto the membership.
ALTER TABLE person_invitations
  ADD COLUMN IF NOT EXISTS access_limits JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Two more per-member limits: company settings (logo, work week) and letting people go.
-- Anyone already on the "HR without finance and private details" preset (all three original
-- limits set) also gets the new ones, so they are restricted like new invitees. Everyone
-- else keeps their current access.
UPDATE organization_memberships
   SET access_limits = access_limits || '{"company": false, "offboarding": false}'::jsonb
 WHERE role = 'hr_admin'
   AND access_limits ->> 'finance' = 'false' AND access_limits ->> 'sensitive' = 'false'
   AND access_limits ->> 'activity' = 'own' AND NOT (access_limits ? 'company');

UPDATE person_invitations
   SET access_limits = access_limits || '{"company": false, "offboarding": false}'::jsonb
 WHERE role = 'hr_admin' AND accepted_at IS NULL
   AND access_limits ->> 'finance' = 'false' AND access_limits ->> 'sensitive' = 'false'
   AND access_limits ->> 'activity' = 'own' AND NOT (access_limits ? 'company');

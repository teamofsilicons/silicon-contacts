-- Older local builds could cache fields granted only to Contacts itself.
-- Shared identity data must contain only fields from the public account profile.
UPDATE identities SET profile = jsonb_strip_nulls(jsonb_build_object(
    'uuid', profile->'uuid', 'id', profile->'id', 'kind', profile->'kind',
    'display_name', profile->'display_name', 'pfp_url', profile->'pfp_url',
    'status', profile->'status'
));

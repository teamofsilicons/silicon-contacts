-- Uploaded Accounts photos moved to its backend address. Most saved copies refresh themselves, but the
-- mute and block list and closed accounts keep the old link. Other photo links are left alone.
UPDATE identities SET profile = jsonb_set(profile, '{pfp_url}', to_jsonb(replace(profile->>'pfp_url',
    'https://accounts.teamofsilicons.com/v1/photos/',
    'https://backend.accounts.teamofsilicons.com/v1/photos/')))
WHERE starts_with(profile->>'pfp_url', 'https://accounts.teamofsilicons.com/v1/photos/');

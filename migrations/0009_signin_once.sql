-- The digest of the secret that the browser which started a sign-in keeps in a cookie.
-- NULL if an earlier version started it. Then the person starts again.
ALTER TABLE oauth_flows ADD COLUMN browser_hash text;

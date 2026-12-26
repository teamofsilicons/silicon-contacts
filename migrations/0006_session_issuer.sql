-- Tokens go only to the Accounts that issued them. Its name is saved, not its address, so a sign-in
-- survives an address change of the same Accounts. Every earlier sign-in came from this one, and so
-- does every one that the version before this saves while both run. That is why the default stays.
ALTER TABLE sessions ADD COLUMN issuer text NOT NULL DEFAULT 'https://accounts.teamofsilicons.com';

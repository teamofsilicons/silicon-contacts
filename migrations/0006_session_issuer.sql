-- Tokens go only to the Accounts that issued them. Its name is saved, not its address, so a sign-in
-- survives an address change of the same Accounts. Every earlier sign-in came from this one.
ALTER TABLE sessions ADD COLUMN issuer text NOT NULL DEFAULT 'https://accounts.teamofsilicons.com';
ALTER TABLE sessions ALTER COLUMN issuer DROP DEFAULT;

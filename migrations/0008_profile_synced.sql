-- When a person's own profile was last read from Accounts with their sign-in. 0: not yet, or by an older version.
ALTER TABLE identities ADD COLUMN synced_at bigint NOT NULL DEFAULT 0;

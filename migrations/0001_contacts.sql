CREATE TABLE identities (
 uuid text PRIMARY KEY, public_id text NOT NULL, profile jsonb NOT NULL,
 timezone text NOT NULL DEFAULT 'UTC', updated_at bigint NOT NULL
);
CREATE INDEX identities_public_id ON identities(public_id);
CREATE TABLE settings (
 owner text PRIMARY KEY REFERENCES identities(uuid),
 mute_unknown boolean NOT NULL DEFAULT false, block_unknown boolean NOT NULL DEFAULT false
);
CREATE TABLE contacts (
 owner text NOT NULL REFERENCES identities(uuid), peer text NOT NULL REFERENCES identities(uuid),
 name text NOT NULL, note text NOT NULL DEFAULT '', photo_id text,
 phone text NOT NULL DEFAULT '', email text NOT NULL DEFAULT '',
 birthday_month int, birthday_day int, birthday_year int,
 trust smallint NOT NULL DEFAULT 1 CHECK(trust BETWEEN 1 AND 255),
 created_at bigint NOT NULL, updated_at bigint NOT NULL,
 PRIMARY KEY(owner,peer), CHECK(owner<>peer),
 CHECK((birthday_month IS NULL AND birthday_day IS NULL AND birthday_year IS NULL) OR (birthday_month BETWEEN 1 AND 12 AND birthday_day BETWEEN 1 AND 31))
);
CREATE TABLE relationships (
 owner text NOT NULL REFERENCES identities(uuid), peer text NOT NULL REFERENCES identities(uuid),
 muted boolean NOT NULL DEFAULT false, blocked boolean NOT NULL DEFAULT false,
 PRIMARY KEY(owner,peer), CHECK(owner<>peer)
);
CREATE TABLE photos (
 id text PRIMARY KEY, owner text NOT NULL REFERENCES identities(uuid), data bytea NOT NULL, created_at bigint NOT NULL
);
CREATE TABLE messages (
 id text PRIMARY KEY, sender text NOT NULL REFERENCES identities(uuid), recipient text NOT NULL REFERENCES identities(uuid),
 body text NOT NULL, created_at bigint NOT NULL, read_at bigint,
 sender_deleted boolean NOT NULL DEFAULT false, recipient_deleted boolean NOT NULL DEFAULT false,
 CHECK(sender<>recipient)
);
CREATE INDEX messages_inbox ON messages(recipient,created_at DESC,id DESC) WHERE NOT recipient_deleted;
CREATE INDEX messages_sent ON messages(sender,created_at DESC,id DESC) WHERE NOT sender_deleted;
CREATE TABLE sessions (
 hash text PRIMARY KEY, owner text NOT NULL REFERENCES identities(uuid), tokens text NOT NULL,
 created_at bigint NOT NULL, expires_at bigint NOT NULL, revoked boolean NOT NULL DEFAULT false
);
CREATE TABLE oauth_flows (
 state_hash text PRIMARY KEY, verifier text NOT NULL, session_token text NOT NULL,
 created_at bigint NOT NULL, finished boolean NOT NULL DEFAULT false
);
CREATE TABLE outbox (
 id bigserial PRIMARY KEY, event_key text UNIQUE NOT NULL, recipient text NOT NULL REFERENCES identities(uuid),
 kind text NOT NULL, payload jsonb NOT NULL, status text NOT NULL DEFAULT 'pending',
 attempts int NOT NULL DEFAULT 0, next_at bigint NOT NULL DEFAULT 0, last_error text, created_at bigint NOT NULL
);
CREATE INDEX outbox_pending ON outbox(next_at,id) WHERE status='pending';
CREATE TABLE subscriptions (owner text PRIMARY KEY REFERENCES identities(uuid), registered_at bigint NOT NULL);
CREATE TABLE operations (
 owner text NOT NULL, key text NOT NULL, fingerprint text NOT NULL, response jsonb NOT NULL, created_at bigint NOT NULL,
 PRIMARY KEY(owner,key)
);
CREATE TABLE schedule_runs (owner text NOT NULL, day text NOT NULL, kind text NOT NULL, PRIMARY KEY(owner,day,kind));

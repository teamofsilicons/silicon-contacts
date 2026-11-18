-- An interface can enroll an owner in Ting without creating a refreshable Contacts session.
ALTER TABLE subscriptions ADD COLUMN interface_enabled boolean NOT NULL DEFAULT false;

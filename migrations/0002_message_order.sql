-- Sequence breaks ties for messages created in the same second.
ALTER TABLE messages ADD COLUMN position bigint GENERATED ALWAYS AS IDENTITY;
CREATE INDEX messages_inbox_order ON messages(recipient,position DESC) WHERE NOT recipient_deleted;
CREATE INDEX messages_sent_order ON messages(sender,position DESC) WHERE NOT sender_deleted;

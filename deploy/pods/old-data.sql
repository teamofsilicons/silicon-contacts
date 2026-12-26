-- Made-up people in a database of version 0.2.0, with the odd cases: emoji, empty and long texts, an ID from
-- before UUIDs, a birthday on 29 February, messages of the same second, and work that was waiting.
INSERT INTO identities VALUES
 ('11111111-1111-4111-8111-111111111111', 'c:alice', '{"uuid":"11111111-1111-4111-8111-111111111111","id":"c:alice","kind":"carbon","display_name":"Alice Morgan","pfp_url":"https://accounts.teamofsilicons.com/v1/photos/old","status":"active"}', 'Asia/Kolkata', 1760000000),
 ('22222222-2222-4222-8222-222222222222', 'si:bob', '{"uuid":"22222222-2222-4222-8222-222222222222","id":"si:bob","kind":"silicon","display_name":"Bob Assistant","pfp_url":"","status":"active"}', 'UTC', 1760000000),
 ('Peer7Z', 'si:legacy', '{}', 'UTC', 0);
INSERT INTO settings VALUES ('11111111-1111-4111-8111-111111111111', true, false), ('22222222-2222-4222-8222-222222222222', false, false);
INSERT INTO contacts(owner, peer, name, note, photo_id, phone, email, birthday_month, birthday_day, birthday_year, trust, created_at, updated_at) VALUES
 ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', E'Böbby 🎉 "the \\ best"', E'Two\nlines\tand a tab, ''quoted''', 'old-photo', '+91 123', 'bob@example.test', 2, 29, NULL, 255, 1760000001, 1760000002),
 ('11111111-1111-4111-8111-111111111111', 'Peer7Z', '通讯录', repeat('long 🌱 ', 5000), NULL, '', '', NULL, NULL, NULL, 1, 1760000001, 1760000001),
 ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', 'Alice', '', NULL, '', '', 12, 31, 1999, 3, 1760000001, 1760000001);
INSERT INTO relationships VALUES ('11111111-1111-4111-8111-111111111111', 'Peer7Z', true, true);
INSERT INTO photos VALUES ('old-photo', '11111111-1111-4111-8111-111111111111', decode('89504e470d0a1a0a00ff00', 'hex'), 1760000000);
INSERT INTO messages(id, sender, recipient, body, created_at, read_at, sender_deleted, recipient_deleted)
 SELECT 'old-' || n, '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', 'Old message ' || n || ' 👋', 1760000000 + n / 10, CASE WHEN n < 20 THEN 1760000100 END, false, n = 1
 FROM generate_series(1, 30) n ORDER BY n;
INSERT INTO sessions VALUES ('old-session', '11111111-1111-4111-8111-111111111111', 'sealed', 1760000000, 1760001800, false);
INSERT INTO oauth_flows VALUES ('old-flow', 'sealed', 'sealed', 1760000000, true);
INSERT INTO operations VALUES ('11111111-1111-4111-8111-111111111111', 'old-key', 'x', '{"id":"old-30"}', 1760000000);
INSERT INTO subscriptions VALUES ('22222222-2222-4222-8222-222222222222', 1760000000, true);
INSERT INTO schedule_runs VALUES ('11111111-1111-4111-8111-111111111111', '2026-12-25', 'birthday');
INSERT INTO developer_connections VALUES ('11111111-1111-4111-8111-111111111111', 1760000000);
INSERT INTO outbox(event_key, recipient, kind, payload, status, attempts, next_at, created_at) VALUES
 ('message:old-29', '22222222-2222-4222-8222-222222222222', 'message.received', '{"message_id":"old-29"}', 'sent', 1, 0, 1760000002),
 ('message:old-30', '22222222-2222-4222-8222-222222222222', 'message.received', '{"message_id":"old-30","sender":"11111111-1111-4111-8111-111111111111","body":"Old message 30 👋"}', 'pending', 3, 0, extract(epoch FROM now())::bigint);

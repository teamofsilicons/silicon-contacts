-- When each kind of timed work is next due. The copy that moves the time forward does the round.
CREATE TABLE timed_work (name text PRIMARY KEY, next_at timestamptz NOT NULL);

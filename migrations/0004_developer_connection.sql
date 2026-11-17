CREATE TABLE developer_connections (
    owner text PRIMARY KEY REFERENCES identities(uuid),
    connected_at bigint NOT NULL
);

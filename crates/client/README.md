# The Rust client for Contacts

Last updated: 2026-12-29

## What this is

`silicon-contacts-client`, a small library for calling the Contacts backend from Rust. The [CLI](../cli/README.md) uses it. It is not published on crates.io, so another repository has to depend on it through Git.

## How it works

The calls are in `src/lib.rs`. `src/endpoints.rs` lists every address the backend and the CLI use.

1. `Client::new(address)` takes the address of a Contacts backend. It must use `https`, except on localhost.
2. `.session(token)` or `.proof(token)` adds the caller's sign-in. The library keeps it in memory only and saves nothing.
3. Each function, such as `contacts`, `save`, `send` or `photo`, makes one API call. The two lists, `contacts` and `messages`, fetch every page and return the whole list. `lookup_many` asks once for every 100 IDs.
4. An error answer becomes an `Error` with the HTTP status, a short code and a sentence for people.

`request` calls any API path that has no function of its own.

```rust
let contacts = Client::new(address)?.session(token);
contacts.send("c:friend", "Hello", "a-key-for-this-message").await?;
```

## How to run and test it

```sh
cargo test --locked -p silicon-contacts-client
```

The end-to-end tests also cover it, through the CLI: see [the backend](../server/README.md#how-to-run-and-test-it).

## Settings and addresses

The library reads no settings: the caller gives the address. `src/endpoints.rs` has each default address and the name of the environment variable that changes it. The backend and the CLI read those.

## Where data is kept

Nowhere.

## Things that surprise people

- `status` is 0 when no answer arrived, for example when the network is down.
- After a failed `send`, use the **same** key again. A new key can send the message twice.
- IDs are always sent as one piece of the path. An ID with `../` in it cannot reach another part of the API.
- Answers are plain JSON values, not Rust types. The fields are in [openapi.yaml](../../web/public/docs/openapi.yaml).

# The Contacts backend for a pod. See deploy/pods/README.md.
FROM rust:1-bookworm AS build
WORKDIR /src
COPY . .
RUN cargo build --release --locked -p silicon-contacts-server --bin contacts-api && install -D target/release/contacts-api /out/server

FROM gcr.io/distroless/cc-debian12:nonroot
COPY --from=build /out/server /server
EXPOSE 8080
ENTRYPOINT ["/server"]

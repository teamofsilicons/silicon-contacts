import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@teamofsilicons/silicon-ui/button";
import { Input } from "@teamofsilicons/silicon-ui/input";
import { PageBar } from "@teamofsilicons/silicon-ui/page-bar";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Ban, BellOff, BookUser, Trash2 } from "lucide-react";
import {
  request,
  useContacts,
  useConversations,
  useMe,
  useMessages,
  type Account,
} from "../api";
import { Avatar, clock, dayName, message, Name, useShell, useTask } from "../parts";

const LIMIT = 10_000;
const parent = { label: "Inbox", href: "/inbox" };

export function Thread({ uuid }: { uuid: string }) {
  const { act, edit } = useShell(),
    contacts = useContacts(),
    conversations = useConversations();
  const contact = contacts.data?.items.find((c) => c.uuid === uuid),
    conversation = conversations.data?.items.find((c) => c.peer.uuid === uuid);
  const peer = contact?.account ?? conversation?.peer;
  if (!peer)
    return (
      <>
        <PageBar parent={parent} title="Conversation" />
        <div className="page">
          {contacts.isPending || conversations.isPending ? (
            <p className="quiet" role="status">
              Loading conversation…
            </p>
          ) : (
            <p className="quiet">
              There are no messages here. <a href="/inbox/new">Start a new one</a>
            </p>
          )}
        </div>
      </>
    );
  const { muted, blocked } = contact ?? conversation!;
  const name = contact?.name ?? conversation?.name;
  const relate = (change: { muted?: boolean; blocked?: boolean }) =>
    act(() => request(`/v1/relationships/${uuid}`, "PUT", change));
  const save = contact ? "Edit contact" : "Save contact";
  return (
    <>
      <PageBar
        parent={parent}
        title={
          <span className="thread-title">
            <Avatar account={peer} photo={contact?.photo_id} name={name} size="small" />
            <Name name={name} id={peer.id} blocked={blocked} />
          </span>
        }
        actions={
          <>
            <Button
              variant="ghost"
              size="sm"
              aria-label={save}
              onClick={() => edit(contact ?? peer)}
            >
              <BookUser size={16} aria-hidden />
              <span className="wide">{save}</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-label={muted ? "Unmute" : "Mute"}
              onClick={() => relate({ muted: !muted })}
            >
              <BellOff size={16} aria-hidden />
              <span className="wide">{muted ? "Unmute" : "Mute"}</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-label={blocked ? "Unblock" : "Block"}
              onClick={() => relate({ blocked: !blocked })}
            >
              <Ban size={16} aria-hidden />
              <span className="wide">{blocked ? "Unblock" : "Block"}</span>
            </Button>
          </>
        }
      />
      <div className="page thread">
        <Messages peer={peer} latest={conversation?.message.id} />
        <Composer peer={peer} />
      </div>
    </>
  );
}

export function NewMessage() {
  return (
    <>
      <PageBar parent={parent} title="New message" />
      <div className="page">
        <Composer />
      </div>
    </>
  );
}

function Messages({ peer, latest }: { peer: Account; latest?: string }) {
  const { notify, confirm } = useShell(),
    client = useQueryClient(),
    { data, isPending, error, hasNextPage, isFetchingNextPage, fetchNextPage } =
      useMessages(peer.uuid);
  const list = useRef<HTMLDivElement>(null),
    end = useRef<HTMLDivElement>(null),
    observed = useRef(new Set<string>());
  // The conversations poll says when something new arrived; only then is this thread loaded again.
  useEffect(() => {
    void client.invalidateQueries({ queryKey: ["messages", peer.uuid] });
  }, [client, peer.uuid, latest]);
  // A message arriving between two loads shifts the pages, so one can be in both.
  const messages = [
    ...new Map(
      data?.pages.flatMap((page) => page.items).map((m) => [m.id, m]),
    ).values(),
  ].reverse();
  const newest = messages.at(-1)?.id;
  useEffect(() => {
    if (newest) end.current?.scrollIntoView({ block: "end" });
  }, [newest]);

  const unread = messages
    .filter((m) => m.sender === peer.uuid && !m.read_at)
    .map((m) => m.id)
    .join();
  // Messages count as read once they have been on a visible screen.
  useEffect(() => {
    if (!unread) return;
    const observer = new IntersectionObserver((entries) => {
      const ids = entries
        .filter((entry) => entry.isIntersecting)
        .map((entry) => (entry.target as HTMLElement).dataset.id!)
        .filter((id) => !observed.current.has(id));
      if (!ids.length || document.visibilityState !== "visible") return;
      ids.forEach((id) => observed.current.add(id));
      request("/v1/messages/read", "POST", { ids })
        .then(() =>
          Promise.all([
            client.invalidateQueries({ queryKey: ["conversations"] }),
            client.invalidateQueries({ queryKey: ["messages", peer.uuid] }),
          ]),
        )
        .catch((e) => {
          ids.forEach((id) => observed.current.delete(id));
          notify("Messages weren’t marked as read", message(e));
        });
    });
    const watch = () => {
      observer.disconnect();
      if (document.visibilityState === "visible")
        list.current
          ?.querySelectorAll("[data-unread]")
          .forEach((element) => observer.observe(element));
    };
    watch();
    document.addEventListener("visibilitychange", watch);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", watch);
    };
  }, [unread, client, notify, peer.uuid]);

  return (
    <div className="messages" ref={list} role="log" aria-label="Messages">
      {hasNextPage && (
        <Button
          variant="secondary"
          size="sm"
          loading={isFetchingNextPage}
          onClick={() => fetchNextPage()}
        >
          Load earlier messages
        </Button>
      )}
      {messages.map((m, index) => {
        const day = dayName(m.created_at),
          mine = m.sender !== peer.uuid;
        return (
          <Fragment key={m.id}>
            {(!index || dayName(messages[index - 1].created_at) !== day) && (
              <p className="day">{day}</p>
            )}
            <article
              className="message"
              data-id={m.id}
              data-mine={mine || undefined}
              data-unread={(!mine && !m.read_at) || undefined}
            >
              <p>
                <span className="sr-only">{mine ? "You: " : ""}</span>
                {m.body}
              </p>
              <footer>
                <time>{clock(m.created_at)}</time>
                <button
                  type="button"
                  aria-label={`Delete message ${m.body.slice(0, 25)}`}
                  onClick={() =>
                    confirm({
                      title: "Delete this message?",
                      body: "This removes the message from your history. The other account keeps their copy.",
                      action: "Delete",
                      run: () => request(`/v1/messages/${m.id}`, "DELETE"),
                    })
                  }
                >
                  <Trash2 size={14} aria-hidden />
                </button>
              </footer>
            </article>
          </Fragment>
        );
      })}
      {!messages.length && (
        <p className="quiet" role="status">
          {isPending
            ? "Loading messages…"
            : error
              ? error.message
              : "Send a little hello."}
        </p>
      )}
      <div ref={end} />
    </div>
  );
}

type Operation = { to: string; body: string; key: string };

function Composer({ peer }: { peer?: Account }) {
  const { navigate } = useShell(),
    client = useQueryClient(),
    account = useMe().data?.account,
    contacts = useContacts();
  const [to, setTo] = useState(""),
    [body, setBody] = useState(""),
    { busy, error, run } = useTask(),
    pending = useRef<Operation | null>(null);

  function send(event: FormEvent) {
    event.preventDefault();
    if (busy || !account || !body.trim()) return;
    void run(async () => {
      const recipient = peer?.uuid ?? to.trim(),
        storageKey = `contacts:pending-send:${account.uuid}`;
      let previous = pending.current;
      try {
        previous ??= JSON.parse(sessionStorage.getItem(storageKey) || "null");
      } catch {
        /* Storage may be unavailable. */
      }
      // Sending the same words again after a lost answer reuses the key, so the message goes out once.
      const operation =
        previous?.to === recipient && previous.body === body
          ? previous
          : { to: recipient, body, key: crypto.randomUUID() };
      pending.current = operation;
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(operation));
      } catch {
        /* Keep the in-memory retry key. */
      }
      const sent = await request<{ recipient: string }>(
        "/v1/messages",
        "POST",
        { to: recipient, body },
        operation.key,
      );
      pending.current = null;
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        /* No persisted draft to clear. */
      }
      setBody("");
      await Promise.all([
        client.invalidateQueries({ queryKey: ["conversations"] }),
        client.invalidateQueries({ queryKey: ["messages", sent.recipient] }),
      ]);
      if (!peer) navigate(`/inbox/${sent.recipient}`);
    });
  }

  return (
    <form className="composer" onSubmit={send}>
      {!peer && (
        <>
          <Input
            label="To"
            placeholder="c:id or si:id"
            required
            autoFocus
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            list="contact-ids"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
          <datalist id="contact-ids">
            {contacts.data?.items.map((c) => (
              <option key={c.uuid} value={c.account.id}>
                {c.name}
              </option>
            ))}
          </datalist>
        </>
      )}
      <div className="compose">
        <textarea
          aria-label="Message"
          placeholder="Write a message"
          rows={1}
          required
          maxLength={LIMIT}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey))
              e.currentTarget.form?.requestSubmit();
          }}
        />
        <Button
          type="submit"
          size="sm"
          aria-label="Send"
          loading={busy}
          disabled={!body.trim()}
        >
          <ArrowUp size={16} aria-hidden />
        </Button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {body.length > LIMIT - 1000 && (
        <p className="note">
          {(LIMIT - body.length).toLocaleString()} characters left
        </p>
      )}
    </form>
  );
}

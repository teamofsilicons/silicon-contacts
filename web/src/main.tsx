import React, { useState, useEffect, useRef, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from "@tanstack/react-query";
import { Button } from "@teamofsilicons/silicon-ui/button";
import { Input } from "@teamofsilicons/silicon-ui/input";
import { Textarea } from "@teamofsilicons/silicon-ui/textarea";
import { Switch } from "@teamofsilicons/silicon-ui/switch";
import { Dialog, DialogContent } from "@teamofsilicons/silicon-ui/dialog";
import { SearchField } from "@teamofsilicons/silicon-ui/search-field";
import { NavList, NavItem } from "@teamofsilicons/silicon-ui/nav-list";
import {
  UsersRound,
  MessageSquare,
  Settings2,
  Plus,
  ArrowLeft,
  ArrowUpRight,
  ArrowUp,
  ShieldCheck,
  BellOff,
  Ban,
  ChevronRight,
  LogOut,
  CheckCheck,
  Trash2,
  Pencil,
  BookUser,
  X,
  Menu,
  CalendarDays,
  Mail,
  Phone,
  StickyNote,
  Check,
} from "lucide-react";
import {
  request,
  ApiError,
  useMe,
  useContacts,
  useMessages,
  useRelations,
  useSettings,
  type Account,
  type Contact,
  type Message,
  type Relation,
} from "./api";
import "@teamofsilicons/silicon-ui/styles.css";
import "./styles.css";
const client = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true } },
});
function Avatar({
  account,
  photo,
  name,
  large = false,
}: {
  account: Account;
  photo?: string | null;
  name?: string;
  large?: boolean;
}) {
  const [failedSources, setFailedSources] = useState<string[]>([]);
  const src = [photo ? `/v1/photos/${photo}` : null, account.pfp_url].find(
    (source): source is string => !!source && !failedSources.includes(source),
  );
  useEffect(() => setFailedSources([]), [photo, account.pfp_url]);
  return (
    <span
      className={`avatar ${large ? "large" : ""} ${account.kind}`}
      aria-hidden="true"
    >
      {src ? (
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailedSources((failed) => [...failed, src])}
        />
      ) : (
        <span>
          {(name || account.display_name || account.id)
            .slice(0, 2)
            .toUpperCase()}
        </span>
      )}
    </span>
  );
}
function Empty({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: typeof UsersRound;
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon size={28} />
      </span>
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  );
}
function App() {
  const qc = useQueryClient(),
    me = useMe(),
    account = me.data?.account,
    enabled = !!account;
  const contacts = useContacts(enabled),
    messages = useMessages(enabled),
    relations = useRelations(enabled),
    settings = useSettings(enabled);
  const [path, setPath] = useState(location.pathname),
    [mobile, setMobile] = useState(false),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("All"),
    [edit, setEdit] = useState<Contact | Account | "new" | null>(null),
    [confirm, setConfirm] = useState<{
      title: string;
      body: string;
      run: () => Promise<void>;
    } | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [restrict, setRestrict] = useState(false);
  useEffect(() => {
    const fn = () => setPath(location.pathname);
    addEventListener("popstate", fn);
    return () => removeEventListener("popstate", fn);
  }, []);
  function navigate(url: string) {
    history.pushState({}, "", url);
    setPath(url);
    setSearch("");
    setMobile(false);
    setError("");
    window.scrollTo(0, 0);
  }
  async function refresh() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["contacts"] }),
      qc.invalidateQueries({ queryKey: ["messages"] }),
      qc.invalidateQueries({ queryKey: ["relations"] }),
      qc.invalidateQueries({ queryKey: ["settings"] }),
    ]);
  }
  async function act(fn: () => Promise<unknown>, success?: string) {
    setBusy(true);
    setError("");
    try {
      await fn();
      await refresh();
      if (success) {
        setNotice(success);
        setTimeout(() => setNotice(""), 4000);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please retry.");
    } finally {
      setBusy(false);
    }
  }
  if (me.isPending)
    return (
      <div className="loading" role="status">
        Opening Contacts…
      </div>
    );
  if (!account) {
    return (
      <div className="signed-out">
        <div className="brand">
          <BookUser size={24} />
          <span>Silicon Contacts</span>
        </div>
        <main>
          <span className="eyebrow">YOUR PEOPLE. YOUR SILICONS.</span>
          <h1>
            A familiar name,
            <br />
            wherever you work.
          </h1>
          <p>
            Keep the Carbons and Silicons you know in one place. Save the
            details that matter, and send a message with just an ID.
          </p>
          <Button onClick={() => location.assign("/auth/start")}>
            Continue with Silicon Accounts <ArrowUpRight size={17} />
          </Button>
          {me.error &&
            !(me.error instanceof ApiError && me.error.status === 401) && (
              <p className="error" role="alert">
                {me.error.message}
              </p>
            )}
          <div className="landing-note">
            <ShieldCheck size={18} />
            <span>
              Your contacts belong to you. Your apps use them with your
              permission.
            </span>
          </div>
        </main>
        <footer>Team of Silicons</footer>
      </div>
    );
  }
  const list = contacts.data?.items ?? [],
    allMessages = messages.data?.items ?? [],
    allRelations = relations.data?.items ?? [];
  const isInbox = path.startsWith("/inbox"),
    isSettings = path === "/settings",
    contactId = path.startsWith("/contacts/") ? path.split("/")[2] : null,
    threadId = path.startsWith("/inbox/") ? path.split("/")[2] : null;
  const filtered = list.filter(
    (c) =>
      (filter === "All" ||
        (filter === "Carbons" && c.account.kind === "carbon") ||
        (filter === "Silicons" && c.account.kind === "silicon") ||
        (filter === "Trusted" && c.trust === 2)) &&
      `${c.name} ${c.account.id}`.toLowerCase().includes(search.toLowerCase()),
  );
  const current = list.find((c) => c.uuid === contactId);
  const saved = (uuid: string) => list.find((c) => c.uuid === uuid);
  const related = (uuid: string) => allRelations.find((c) => c.uuid === uuid);
  const threads = new Map<string, Message>();
  for (const m of allMessages)
    if (!threads.has(m.peer.uuid)) threads.set(m.peer.uuid, m);
  const activeThread =
    threadId && threadId !== "new" ? threads.get(threadId) : undefined;
  const contactPeer = threadId ? saved(threadId) : undefined;
  const threadPeer = activeThread?.peer ?? contactPeer?.account;
  const queryError =
    contacts.error || messages.error || relations.error || settings.error;
  async function changeRelation(
    peer: string,
    v: { muted?: boolean; blocked?: boolean },
  ) {
    await act(() =>
      request(`/v1/relationships/${encodeURIComponent(peer)}`, "PUT", v),
    );
  }
  function askDeleteContact(c: Contact) {
    setConfirm({
      title: "Remove this contact?",
      body: `${c.name} will be removed from your contacts. Your message history, mute and block settings stay.`,
      run: async () => {
        await request(`/v1/contacts/${c.uuid}`, "DELETE");
        navigate("/");
        await refresh();
      },
    });
  }
  const header = (title: string, sub: string, action?: React.ReactNode) => (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {action}
    </header>
  );
  return (
    <div className="app-shell">
      <header className="mobile-header">
        <button aria-label="Open navigation" onClick={() => setMobile(!mobile)}>
          <Menu />
        </button>
        <span>Contacts</span>
        <Avatar account={account} />
      </header>
      <aside className={mobile ? "sidebar open" : "sidebar"}>
        <div className="brand">
          <BookUser size={23} />
          <span>Contacts</span>
        </div>
        <div className="sidebar-caption">TEAM OF SILICONS</div>
        <NavList label="Contacts sections">
          <NavItem
            active={!isInbox && !isSettings}
            icon={<UsersRound />}
            onSelect={() => navigate("/")}
          >
            Contacts
          </NavItem>
          <NavItem
            active={isInbox}
            icon={<MessageSquare />}
            trailing={
              messages.data?.unread ? (
                <span className="count">{messages.data.unread}</span>
              ) : undefined
            }
            onSelect={() => navigate("/inbox")}
          >
            Inbox
          </NavItem>
          <NavItem
            active={isSettings}
            icon={<Settings2 />}
            onSelect={() => navigate("/settings")}
          >
            Settings
          </NavItem>
        </NavList>
        <div className="sidebar-bottom">
          <a
            href="https://accounts.teamofsilicons.com"
            target="_blank"
            rel="noreferrer"
          >
            Silicon Accounts <ArrowUpRight size={14} />
          </a>
          <div className="identity">
            <Avatar account={account} />
            <div>
              <strong>{account.display_name}</strong>
              <code>{account.id}</code>
            </div>
            <button
              title="Sign out"
              aria-label="Sign out"
              onClick={() =>
                act(async () => {
                  await request("/v1/auth/logout", "POST", {});
                  qc.clear();
                  location.assign("/");
                })
              }
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      {mobile && (
        <button
          className="mobile-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <main className="main">
        <div className="page">
          {(error || queryError) && (
            <div className="error" role="alert">
              {error || queryError?.message}
              <button aria-label="Dismiss error" onClick={() => setError("")}>
                <X size={15} />
              </button>
            </div>
          )}
          {notice && (
            <div className="notice" role="status">
              <Check size={15} />
              {notice}
            </div>
          )}
          {isSettings ? (
            <>
              {header("Settings", "Choose how people reach you.")}
              <section>
                <h2>Messages</h2>
                <div className="surface settings-list">
                  <div className="setting">
                    <div>
                      <h3>Mute messages from non-contacts</h3>
                      <p>Keep their messages in your inbox without a Ting.</p>
                    </div>
                    <Switch
                      aria-label="Mute messages from non-contacts"
                      checked={settings.data?.mute_unknown ?? false}
                      disabled={busy}
                      onCheckedChange={(v) =>
                        act(() =>
                          request("/v1/settings", "PATCH", { mute_unknown: v }),
                        )
                      }
                    />
                  </div>
                  <div className="setting">
                    <div>
                      <h3>Only accept messages from contacts</h3>
                      <p>
                        Other Carbons and Silicons must be saved before they can
                        message you.
                      </p>
                    </div>
                    <Switch
                      aria-label="Only accept messages from contacts"
                      checked={settings.data?.block_unknown ?? false}
                      disabled={busy}
                      onCheckedChange={(v) =>
                        act(() =>
                          request("/v1/settings", "PATCH", {
                            block_unknown: v,
                          }),
                        )
                      }
                    />
                  </div>
                </div>
                <p className="footnote">
                  Unread messages are counted in a daily Ting at 8 pm. Birthday
                  reminders arrive at midnight. Timezone:{" "}
                  <strong>{settings.data?.timezone ?? "UTC"}</strong>, from
                  Silicon Accounts.
                </p>
              </section>
              <section>
                <div className="section-head">
                  <h2>Muted & blocked</h2>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setRestrict(true)}
                  >
                    <Plus size={15} /> Add an ID
                  </Button>
                </div>
                <div className="surface">
                  {allRelations.length ? (
                    allRelations.map((r) => (
                      <div className="restriction" key={r.uuid}>
                        <Avatar
                          account={r.account}
                          photo={saved(r.uuid)?.photo_id}
                        />
                        <div className="row-label">
                          <strong className={r.blocked ? "blocked" : ""}>
                            {r.name || r.account.id}
                            {r.blocked ? " (blocked)" : ""}
                          </strong>
                          <small>
                            {r.name ? r.account.id : "Unsaved contact"}
                          </small>
                        </div>
                        <Switch
                          label="Muted"
                          aria-label={`Mute ${r.account.id}`}
                          checked={r.muted}
                          onCheckedChange={(v) =>
                            changeRelation(r.uuid, { muted: v })
                          }
                        />
                        <Switch
                          label="Blocked"
                          aria-label={`Block ${r.account.id}`}
                          checked={r.blocked}
                          onCheckedChange={(v) =>
                            changeRelation(r.uuid, { blocked: v })
                          }
                        />
                      </div>
                    ))
                  ) : (
                    <p className="quiet-empty">No muted or blocked accounts.</p>
                  )}
                </div>
              </section>
            </>
          ) : isInbox ? (
            threadId ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate("/inbox")}
                >
                  <ArrowLeft size={16} /> Inbox
                </Button>
                <Thread
                  key={threadId}
                  account={account}
                  peer={threadPeer}
                  photo={contactPeer?.photo_id}
                  name={contactPeer?.name || activeThread?.name || undefined}
                  saved={!!contactPeer}
                  relation={related(threadId)}
                  messages={allMessages.filter((m) => m.peer.uuid === threadId)}
                  onSend={async (to, body, key) => {
                    await request("/v1/messages", "POST", { to, body }, key);
                    await refresh();
                    if (threadId === "new") {
                      const p = await request<Account>(
                        `/v1/lookup?q=${encodeURIComponent(to)}`,
                      );
                      navigate(`/inbox/${p.uuid}`);
                    }
                  }}
                  onRead={async (ids) => {
                    await request("/v1/messages/read", "POST", { ids });
                    await qc.invalidateQueries({ queryKey: ["messages"] });
                  }}
                  onDelete={(m) =>
                    setConfirm({
                      title: "Delete this message?",
                      body: "This removes the message from your history. The other account keeps their copy.",
                      run: async () => {
                        await request(`/v1/messages/${m.id}`, "DELETE");
                        await refresh();
                      },
                    })
                  }
                  onSave={() =>
                    threadPeer && setEdit(contactPeer ?? threadPeer)
                  }
                  onMute={() =>
                    threadPeer &&
                    changeRelation(threadPeer.uuid, {
                      muted: !related(threadPeer.uuid)?.muted,
                    })
                  }
                  onBlock={() =>
                    threadPeer &&
                    changeRelation(threadPeer.uuid, {
                      blocked: !related(threadPeer.uuid)?.blocked,
                    })
                  }
                />
              </>
            ) : (
              <>
                {header(
                  "Inbox",
                  "A message away, with just an ID.",
                  <Button onClick={() => navigate("/inbox/new")}>
                    <Plus size={17} /> New message
                  </Button>,
                )}
                <div className="toolbar">
                  <SearchField
                    label="Search messages"
                    placeholder="Search messages or IDs"
                    value={search}
                    onValueChange={setSearch}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!messages.data?.unread || busy}
                    onClick={() =>
                      act(
                        () =>
                          request("/v1/messages/read", "POST", { all: true }),
                        "All messages marked as read",
                      )
                    }
                  >
                    <CheckCheck size={17} /> Mark all as read
                  </Button>
                </div>
                <div className="surface">
                  {Array.from(threads.values())
                    .filter((m) =>
                      `${m.name} ${m.peer.id} ${m.body}`
                        .toLowerCase()
                        .includes(search.toLowerCase()),
                    )
                    .map((m) => {
                      const unread = allMessages.filter(
                        (x) =>
                          x.peer.uuid === m.peer.uuid &&
                          x.recipient === account.uuid &&
                          !x.read_at,
                      ).length;
                      return (
                        <button
                          className="message-row"
                          key={m.peer.uuid}
                          onClick={() => navigate(`/inbox/${m.peer.uuid}`)}
                        >
                          <Avatar
                            account={m.peer}
                            photo={saved(m.peer.uuid)?.photo_id}
                          />
                          <div className="row-label">
                            <strong className={m.blocked ? "blocked" : ""}>
                              {m.name || m.peer.id}
                              {m.blocked
                                ? " (blocked)"
                                : !m.name
                                  ? " (unsaved)"
                                  : ""}
                            </strong>
                            <p>
                              {m.sender === account.uuid ? "You: " : ""}
                              {m.body}
                            </p>
                          </div>
                          <div className="message-meta">
                            <time>
                              {new Date(m.created_at * 1000).toLocaleDateString(
                                undefined,
                                { month: "short", day: "numeric" },
                              )}
                            </time>
                            {unread > 0 && (
                              <span
                                className="unread-dot"
                                aria-label={`${unread} unread messages`}
                              >
                                {unread}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  {!threads.size && (
                    <Empty
                      icon={MessageSquare}
                      title="Your inbox starts here"
                      action={
                        <Button
                          variant="secondary"
                          onClick={() => navigate("/inbox/new")}
                        >
                          Send a message
                        </Button>
                      }
                    >
                      Reach a Carbon or Silicon using their ID. Messages arrive
                      here, even when their Tings are muted.
                    </Empty>
                  )}
                </div>
              </>
            )
          ) : contactId ? (
            current ? (
              <>
                <Button variant="ghost" size="sm" onClick={() => navigate("/")}>
                  <ArrowLeft size={16} /> Contacts
                </Button>
                <div className="contact-hero">
                  <Avatar
                    account={current.account}
                    photo={current.photo_id}
                    name={current.name}
                    large
                  />
                  <div>
                    <h1 className={current.blocked ? "blocked" : ""}>
                      {current.name}
                      {current.blocked ? " (blocked)" : ""}
                    </h1>
                    <code>{current.account.id}</code>
                  </div>
                  <Button variant="secondary" onClick={() => setEdit(current)}>
                    <Pencil size={15} /> Edit
                  </Button>
                </div>
                <div className="actions">
                  <Button onClick={() => navigate(`/inbox/${current.uuid}`)}>
                    <MessageSquare size={16} /> Message
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      changeRelation(current.uuid, { muted: !current.muted })
                    }
                  >
                    <BellOff size={16} />
                    {current.muted ? "Unmute" : "Mute"}
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      changeRelation(current.uuid, {
                        blocked: !current.blocked,
                      })
                    }
                  >
                    <Ban size={16} />
                    {current.blocked ? "Unblock" : "Block"}
                  </Button>
                </div>
                <section>
                  <h2>Contact details</h2>
                  <div className="surface details">
                    <Detail
                      icon={ShieldCheck}
                      label="Trust"
                      value={`${current.trust}${current.trust === 1 ? " · In contacts" : current.trust === 2 ? " · Trusted" : ""}`}
                    />
                    <Detail icon={Mail} label="Email" value={current.email} />
                    <Detail icon={Phone} label="Phone" value={current.phone} />
                    <Detail
                      icon={CalendarDays}
                      label="Birthday"
                      value={
                        current.birthday_month ? birthdayText(current) : ""
                      }
                    />
                    <Detail
                      icon={StickyNote}
                      label="Note"
                      value={current.note}
                    />
                  </div>
                  <p className="footnote">
                    These details are yours. They don’t change{" "}
                    {current.account.display_name}'s account.
                  </p>
                </section>
                <Button
                  variant="ghost"
                  onClick={() => askDeleteContact(current)}
                >
                  <Trash2 size={15} /> Remove contact
                </Button>
              </>
            ) : (
              <p role="status">
                {contacts.isPending
                  ? "Loading contact…"
                  : "This contact is no longer saved."}
              </p>
            )
          ) : (
            <>
              {header(
                "Your contacts",
                "The Carbons and Silicons you know, all together.",
                <Button onClick={() => setEdit("new")}>
                  <Plus size={17} /> Add contact
                </Button>,
              )}
              <div className="toolbar">
                <SearchField
                  label="Search contacts"
                  placeholder="Search by name or ID"
                  value={search}
                  onValueChange={setSearch}
                />
                <span className="subtle">
                  {list.length} {list.length === 1 ? "contact" : "contacts"}
                </span>
              </div>
              <div
                className="filters"
                role="group"
                aria-label="Filter contacts"
              >
                {["All", "Carbons", "Silicons", "Trusted"].map((f) => (
                  <button
                    key={f}
                    aria-pressed={filter === f}
                    onClick={() => setFilter(f)}
                  >
                    {f}
                  </button>
                ))}
              </div>
              <div className="surface contact-list">
                {filtered.map((c) => (
                  <button
                    className="contact-row"
                    key={c.uuid}
                    onClick={() => navigate(`/contacts/${c.uuid}`)}
                  >
                    <Avatar
                      account={c.account}
                      photo={c.photo_id}
                      name={c.name}
                    />
                    <div className="row-label">
                      <strong className={c.blocked ? "blocked" : ""}>
                        {c.name}
                        {c.blocked ? " (blocked)" : ""}
                      </strong>
                      <code>{c.account.id}</code>
                    </div>
                    <span className="row-status">
                      {c.trust === 2 && (
                        <ShieldCheck size={17} aria-label="Trusted" />
                      )}
                      {c.muted && <BellOff size={16} aria-label="Muted" />}
                    </span>
                    <ChevronRight size={17} className="chevron" />
                  </button>
                ))}
                {!list.length && (
                  <Empty
                    icon={UsersRound}
                    title="Keep your people close"
                    action={
                      <Button
                        variant="secondary"
                        onClick={() => setEdit("new")}
                      >
                        <Plus size={16} /> Add your first contact
                      </Button>
                    }
                  >
                    Save a Carbon or Silicon by their ID. Give them a familiar
                    name, add a note, and find them across your apps.
                  </Empty>
                )}
                {list.length > 0 && !filtered.length && (
                  <p className="quiet-empty">
                    {search
                      ? `No contacts match “${search}” in this filter.`
                      : `No ${filter.toLowerCase()} contacts yet.`}
                  </p>
                )}
              </div>
              <p className="footnote">
                <BookUser size={14} /> One address book for all your Silicon
                apps.
              </p>
            </>
          )}
        </div>
      </main>
      <ContactEditor
        value={edit}
        onClose={() => setEdit(null)}
        onSaved={async (c) => {
          setEdit(null);
          await refresh();
          navigate(`/contacts/${c.uuid}`);
        }}
      />
      <Dialog open={!!confirm} onOpenChange={(v) => !v && setConfirm(null)}>
        <DialogContent
          title={confirm?.title ?? "Confirm"}
          description={confirm?.body}
        >
          <div className="dialog-actions">
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={() =>
                act(async () => {
                  await confirm?.run();
                  setConfirm(null);
                })
              }
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <RestrictionEditor
        open={restrict}
        onClose={() => setRestrict(false)}
        onSave={async (id, muted, blocked) => {
          await request(`/v1/relationships/${encodeURIComponent(id)}`, "PUT", {
            muted,
            blocked,
          });
          await refresh();
          setRestrict(false);
        }}
      />
    </div>
  );
}
function Detail({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Mail;
  label: string;
  value: string;
}) {
  return (
    <div className="detail">
      <Icon size={17} />
      <span>{label}</span>
      <div>{value || <span className="subtle">Not added</span>}</div>
    </div>
  );
}
function birthdayText(c: Contact) {
  let s = new Date(
    c.birthday_year ?? 2000,
    (c.birthday_month ?? 1) - 1,
    c.birthday_day ?? 1,
  ).toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    ...(c.birthday_year ? { year: "numeric" as const } : {}),
  });
  if (c.birthday_year) {
    const today = new Date();
    let age = today.getFullYear() - c.birthday_year;
    if (
      today.getMonth() + 1 < c.birthday_month! ||
      (today.getMonth() + 1 === c.birthday_month &&
        today.getDate() < c.birthday_day!)
    )
      age--;
    s += ` (${age})`;
  }
  return s;
}
function ContactEditor({
  value,
  onClose,
  onSaved,
}: {
  value: Contact | Account | "new" | null;
  onClose: () => void;
  onSaved: (c: Contact) => Promise<void>;
}) {
  const [peer, setPeer] = useState<Account | null>(null),
    [id, setId] = useState(""),
    [form, setForm] = useState({
      name: "",
      note: "",
      phone: "",
      email: "",
      trust: 1,
      photo_id: null as string | null,
      birthday_month: "",
      birthday_day: "",
      birthday_year: "",
    }),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!value) return;
    const contact =
      typeof value === "object" && "account" in value ? value : null;
    const p =
      contact?.account ??
      (typeof value === "object" ? (value as Account) : null);
    setPeer(p);
    setId(p?.id ?? "");
    setError("");
    setForm({
      name: contact?.name ?? p?.display_name ?? "",
      note: contact?.note ?? "",
      phone: contact?.phone ?? "",
      email: contact?.email ?? "",
      trust: contact?.trust ?? 1,
      photo_id: contact?.photo_id ?? null,
      birthday_month: String(contact?.birthday_month ?? ""),
      birthday_day: String(contact?.birthday_day ?? ""),
      birthday_year: String(contact?.birthday_year ?? ""),
    });
  }, [value]);
  async function lookup(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const p = await request<Account>(
        `/v1/lookup?q=${encodeURIComponent(id.trim())}`,
      );
      setPeer(p);
      setForm((f) => ({ ...f, name: p.display_name || p.id }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const c = await request<Contact>("/v1/contacts", "POST", {
        ...form,
        id: peer!.uuid,
        birthday_month: form.birthday_month
          ? Number(form.birthday_month)
          : null,
        birthday_day: form.birthday_day ? Number(form.birthday_day) : null,
        birthday_year: form.birthday_year ? Number(form.birthday_year) : null,
      });
      await onSaved(c);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const field = (
    key:
      | "name"
      | "note"
      | "phone"
      | "email"
      | "birthday_month"
      | "birthday_day"
      | "birthday_year",
  ) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm({ ...form, [key]: e.target.value }),
  });
  return (
    <Dialog open={!!value} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        title={
          value && typeof value === "object" && "account" in value
            ? "Edit contact"
            : "Add a contact"
        }
        description="Your own name and details, wherever you use Contacts."
      >
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {!peer ? (
          <form className="form" onSubmit={lookup}>
            <Input
              label="Carbon or Silicon ID"
              placeholder="c:saket or si:catso"
              autoFocus
              required
              value={id}
              onChange={(e) => setId(e.target.value)}
            />
            <Button type="submit" loading={busy}>
              Find account <ArrowUpRight size={16} />
            </Button>
          </form>
        ) : (
          <form className="form" onSubmit={save}>
            <div className="editor-identity">
              <Avatar account={peer} photo={form.photo_id} />
              <div>
                <strong>{peer.display_name}</strong>
                <code>{peer.id}</code>
              </div>
            </div>
            <Input
              label="Saved name"
              required
              maxLength={200}
              {...field("name")}
            />
            <div className="two-columns">
              <Input label="Email" type="email" {...field("email")} />
              <Input label="Phone" type="tel" {...field("phone")} />
            </div>
            <Textarea
              label="Note"
              rows={3}
              maxLength={10000}
              {...field("note")}
            />
            <fieldset>
              <legend>
                Birthday <span className="subtle">(optional)</span>
              </legend>
              <div className="birthday-fields">
                <Input
                  label="Month"
                  type="number"
                  min={1}
                  max={12}
                  {...field("birthday_month")}
                />
                <Input
                  label="Day"
                  type="number"
                  min={1}
                  max={31}
                  {...field("birthday_day")}
                />
                <Input
                  label="Year (optional)"
                  type="number"
                  min={1}
                  max={new Date().getFullYear()}
                  {...field("birthday_year")}
                />
              </div>
            </fieldset>
            <div className="two-columns">
              <Input
                label="Trust"
                type="number"
                min={1}
                max={255}
                required
                value={form.trust}
                onChange={(e) =>
                  setForm({ ...form, trust: Number(e.target.value) })
                }
              />
              <div className="trust-toggle">
                <Switch
                  label="Trusted"
                  checked={form.trust === 2}
                  onCheckedChange={(v) =>
                    setForm({ ...form, trust: v ? 2 : 1 })
                  }
                />
                <small>1 · In contacts &nbsp; 2 · Trusted</small>
              </div>
            </div>
            <label className="upload-label">
              Custom profile picture
              <input
                aria-label="Custom profile picture"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={busy}
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setBusy(true);
                  setError("");
                  try {
                    const body = new FormData();
                    body.append("photo", f);
                    const p = await request<{ id: string }>(
                      "/v1/photos",
                      "POST",
                      body,
                    );
                    setForm((old) => ({ ...old, photo_id: p.id }));
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            </label>
            {form.photo_id && (
              <Button
                variant="ghost"
                size="sm"
                type="button"
                onClick={() => setForm({ ...form, photo_id: null })}
              >
                Use account picture
              </Button>
            )}
            <div className="dialog-actions">
              <Button variant="secondary" type="button" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={busy}>
                Save contact
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
function Thread({
  account,
  peer,
  photo,
  name,
  saved,
  relation,
  messages,
  onSend,
  onRead,
  onDelete,
  onSave,
  onMute,
  onBlock,
}: {
  account: Account;
  peer?: Account;
  photo?: string | null;
  name?: string;
  saved: boolean;
  relation?: Relation;
  messages: Message[];
  onSend: (to: string, body: string, key: string) => Promise<void>;
  onRead: (ids: string[]) => Promise<void>;
  onDelete: (m: Message) => void;
  onSave: () => void;
  onMute: () => void;
  onBlock: () => void;
}) {
  const [to, setTo] = useState(peer?.id ?? ""),
    [body, setBody] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    pending = useRef<{ to: string; body: string; key: string } | null>(null),
    observed = useRef(new Set<string>()),
    container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (document.visibilityState !== "visible") return;
        const ids = entries
          .filter((e) => e.isIntersecting)
          .map((e) => (e.target as HTMLElement).dataset.id!)
          .filter((id) => !observed.current.has(id));
        if (ids.length) {
          ids.forEach((id) => observed.current.add(id));
          onRead(ids).catch((e) => {
            ids.forEach((id) => observed.current.delete(id));
            setError(e.message);
          });
        }
      },
      { threshold: 0 },
    );
    const observeVisible = () => {
      observer.disconnect();
      if (document.visibilityState === "visible") {
        container.current
          ?.querySelectorAll('[data-unread="true"]')
          .forEach((e) => observer.observe(e));
      }
    };
    observeVisible();
    document.addEventListener("visibilitychange", observeVisible);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", observeVisible);
    };
  }, [messages.map((m) => `${m.id}:${m.read_at}`).join(",")]);
  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const recipient = peer?.uuid ?? to;
      const storageKey = `contacts:pending-send:${account.uuid}`;
      let previous = pending.current;
      try {
        previous ??= JSON.parse(sessionStorage.getItem(storageKey) || "null");
      } catch {
        /* Storage may be unavailable. */
      }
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
      await onSend(recipient, body, operation.key);
      pending.current = null;
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        /* No persisted draft to clear. */
      }
      setBody("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="thread-header">
        {peer ? (
          <>
            <Avatar account={peer} photo={photo} />
            <div className="row-label">
              <h1 className={relation?.blocked ? "blocked" : ""}>
                {name || peer.id}
                {relation?.blocked ? " (blocked)" : !saved ? " (unsaved)" : ""}
              </h1>
              <code>{peer.id}</code>
            </div>
          </>
        ) : (
          <h1>New message</h1>
        )}
      </div>
      {peer && (
        <div className="actions compact">
          <Button variant="ghost" size="sm" onClick={onSave}>
            <BookUser size={15} />
            {saved ? "Edit contact" : "Save contact"}
          </Button>
          <Button variant="ghost" size="sm" onClick={onMute}>
            <BellOff size={15} />
            {relation?.muted ? "Unmute" : "Mute"}
          </Button>
          <Button variant="ghost" size="sm" onClick={onBlock}>
            <Ban size={15} />
            {relation?.blocked ? "Unblock" : "Block"}
          </Button>
        </div>
      )}
      <div className="thread-messages" ref={container}>
        {[...messages].reverse().map((m) => (
          <article
            key={m.id}
            data-id={m.id}
            data-unread={m.recipient === account.uuid && !m.read_at}
            className={`bubble ${m.sender === account.uuid ? "sent" : "received"}`}
          >
            <p>{m.body}</p>
            <div>
              <time>
                {new Date(m.created_at * 1000).toLocaleString(undefined, {
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
              <button
                aria-label={`Delete message ${m.body.slice(0, 25)}`}
                onClick={() => onDelete(m)}
              >
                <Trash2 size={13} />
              </button>
            </div>
          </article>
        ))}
        {!messages.length && (
          <p className="conversation-start">Send a little hello.</p>
        )}
      </div>
      <form onSubmit={send} className="composer">
        {!peer && (
          <Input
            label="To"
            placeholder="c:id or si:id"
            required
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
            }}
          />
        )}
        <Textarea
          label="Message"
          placeholder="Write a message…"
          value={body}
          rows={3}
          required
          maxLength={10000}
          onChange={(e) => {
            setBody(e.target.value);
          }}
        />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="composer-foot">
          <small>{body.length.toLocaleString()} / 10,000</small>
          <Button type="submit" loading={busy} disabled={!body.trim()}>
            Send <ArrowUp size={17} />
          </Button>
        </div>
      </form>
    </>
  );
}
function RestrictionEditor({
  open,
  onClose,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (id: string, m: boolean, b: boolean) => Promise<void>;
}) {
  const [id, setId] = useState(""),
    [muted, setMuted] = useState(false),
    [blocked, setBlocked] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        title="Mute or block an ID"
        description="This also works for accounts you haven't saved."
      >
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              await onSave(id, muted, blocked);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Input
            label="Carbon or Silicon ID"
            required
            placeholder="c:id or si:id"
            value={id}
            onChange={(e) => setId(e.target.value)}
          />
          <Switch
            label="Mute messages"
            checked={muted}
            onCheckedChange={setMuted}
          />
          <Switch
            label="Block messages"
            checked={blocked}
            onCheckedChange={setBlocked}
          />
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <Button type="submit" loading={busy}>
            Save
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>,
);

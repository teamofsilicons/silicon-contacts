import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  AccountMenu,
  AccountMenuItem,
} from "@teamofsilicons/silicon-ui/account-menu";
import { Alert } from "@teamofsilicons/silicon-ui/alert";
import { AppShell } from "@teamofsilicons/silicon-ui/app-shell";
import { Badge } from "@teamofsilicons/silicon-ui/badge";
import { ButtonLink } from "@teamofsilicons/silicon-ui/button-link";
import { NavItem, NavList } from "@teamofsilicons/silicon-ui/nav-list";
import Toast from "@teamofsilicons/silicon-ui/toast";
import { useQueryClient } from "@tanstack/react-query";
import {
  LogOut,
  MessageSquare,
  Plus,
  Settings2,
  UserRound,
  UsersRound,
} from "lucide-react";
import {
  ApiError,
  request,
  useContacts,
  useConversations,
  useMe,
  type Account,
  type Contact as ContactData,
} from "./api";
import { Contact } from "./pages/contact";
import { Contacts } from "./pages/contacts";
import { Inbox } from "./pages/inbox";
import { Settings } from "./pages/settings";
import { NewMessage, Thread } from "./pages/thread";
import { message, ShellContext, type Confirmation } from "./parts";

const dialogs = () => import("./dialogs"),
  ContactEditor = lazy(async () => ({ default: (await dialogs()).ContactEditor })),
  Confirm = lazy(async () => ({ default: (await dialogs()).Confirm }));

const SECTIONS = [
  { href: "/", label: "Contacts", Icon: UsersRound },
  { href: "/inbox", label: "Inbox", Icon: MessageSquare },
  { href: "/settings", label: "Settings", Icon: Settings2 },
];

function Page({ path }: { path: string }) {
  const [, section, id] = path.split("/");
  if (section === "inbox")
    return id === "new" ? (
      <NewMessage />
    ) : id ? (
      <Thread key={id} uuid={id} />
    ) : (
      <Inbox />
    );
  if (section === "settings") return <Settings />;
  if (section === "contacts" && id) return <Contact key={id} uuid={id} />;
  return <Contacts />;
}

export function App() {
  const client = useQueryClient(),
    me = useMe(),
    contacts = useContacts(),
    conversations = useConversations(),
    account = me.data?.account,
    unread = conversations.data?.unread ?? 0;
  const [path, setPath] = useState(location.pathname),
    [toast, setToast] = useState({ open: false, title: "", description: "" }),
    [edit, setEdit] = useState<ContactData | Account | "new" | null>(null),
    [confirm, setConfirm] = useState<Confirmation | null>(null);

  const navigate = useCallback((to: string) => {
    if (to !== location.pathname) history.pushState(null, "", to);
    setPath(to);
  }, []);
  useEffect(() => {
    const back = () => setPath(location.pathname);
    // Every link to a page of the app is an ordinary link, followed here without loading the document again.
    const follow = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.("a");
      if (
        !link ||
        event.defaultPrevented ||
        event.button ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        link.target ||
        link.origin !== location.origin ||
        !/^\/($|contacts\/|inbox|settings)/.test(link.pathname)
      )
        return;
      event.preventDefault();
      navigate(link.pathname);
    };
    addEventListener("popstate", back);
    document.addEventListener("click", follow);
    return () => {
      removeEventListener("popstate", back);
      document.removeEventListener("click", follow);
    };
  }, [navigate]);

  const active =
    SECTIONS.slice(1).find(({ href }) => path.startsWith(href)) ?? SECTIONS[0];
  useEffect(() => {
    // From 900px the page box scrolls, under it the window does.
    document.getElementById("main")?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }, [path]);
  useEffect(() => {
    // Forms load after the page, so opening the first one is instant.
    const timer = setTimeout(dialogs, 1500);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    document.title = `${unread ? `(${unread}) ` : ""}${active.label} · Silicon Contacts`;
  }, [active, unread]);

  const shell = useMemo(() => {
    const notify = (title: string, description = "") =>
      setToast({ open: true, title, description });
    return {
      navigate,
      notify,
      edit: setEdit,
      confirm: setConfirm,
      act: async (change: () => Promise<unknown>) => {
        try {
          await change();
          await client.invalidateQueries();
          return true;
        } catch (e) {
          notify("That didn’t work", message(e));
          return false;
        }
      },
    };
  }, [navigate, client]);

  async function signOut() {
    try {
      await request("/v1/auth/logout", "POST", {});
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401))
        return shell.notify("You’re still signed in", message(e));
    }
    location.assign("/");
  }
  const commands = [
    ...SECTIONS.map(({ href, label, Icon }) => ({
      id: href,
      label,
      group: "Go to",
      icon: <Icon size={16} />,
    })),
    { id: "add", label: "Add contact", group: "Do", icon: <Plus size={16} /> },
    {
      id: "/inbox/new",
      label: "New message",
      group: "Do",
      icon: <MessageSquare size={16} />,
    },
    { id: "out", label: "Sign out", group: "Do", icon: <LogOut size={16} /> },
    ...(contacts.data?.items ?? []).map((c) => ({
      id: `/contacts/${c.uuid}`,
      label: c.name,
      description: c.account.id,
      group: "Contacts",
      icon: <UserRound size={16} />,
    })),
  ];
  const problem = me.error ?? contacts.error ?? conversations.error;

  return (
    <ShellContext value={shell}>
      <AppShell
        brand={
          <a className="brand" href="/">
            <svg viewBox="0 0 24 11" height="11" fill="currentColor" aria-hidden>
              <rect width="11" height="11" rx="2" />
              <circle cx="18.5" cy="5.5" r="5.5" />
            </svg>
            <span>
              Team of Silicons <span className="brand-product">Contacts</span>
            </span>
          </a>
        }
        nav={
          <NavList label="Contacts sections" className="nav">
            {SECTIONS.map(({ href, label, Icon }) => (
              <NavItem
                key={href}
                href={href}
                icon={<Icon strokeWidth={2} aria-hidden />}
                active={href === active.href}
                trailing={
                  href === "/inbox" && unread ? (
                    <Badge tone="blue" size="sm" aria-label={`${unread} unread`}>
                      {unread}
                    </Badge>
                  ) : undefined
                }
              >
                {label}
              </NavItem>
            ))}
          </NavList>
        }
        account={(place) =>
          account && (
            <AccountMenu
              name={account.display_name || account.id}
              avatarSrc={account.pfp_url || undefined}
              detail={account.id}
              presentation={place === "menu" ? "list" : "menu"}
            >
              <AccountMenuItem
                icon={<UserRound size={16} aria-hidden />}
                href="https://accounts.teamofsilicons.com"
              >
                Silicon Accounts
              </AccountMenuItem>
              <AccountMenuItem icon={<LogOut size={16} aria-hidden />} onClick={signOut}>
                Sign out
              </AccountMenuItem>
            </AccountMenu>
          )
        }
        links={
          <>
            <ButtonLink
              variant="soft"
              size="xs"
              href="https://developers.teamofsilicons.com"
            >
              Developers
            </ButtonLink>
            <ButtonLink variant="soft" size="xs" href="/docs/api.md">
              API
            </ButtonLink>
          </>
        }
        sidebarLabel="Contacts sidebar"
        storageKey="contacts:sidebar"
        commands={commands}
        commandsPlaceholder="Search contacts and pages"
        onCommand={({ id }) => {
          if (id === "add") setEdit("new");
          else if (id === "out") void signOut();
          else navigate(id);
        }}
      >
        {problem && !(problem instanceof ApiError && problem.status === 401) && (
          <Alert className="problem" tone="danger" title="Contacts could not load everything">
            {problem.message}
          </Alert>
        )}
        <Page path={path} />
      </AppShell>
      <Suspense>
        {edit && <ContactEditor value={edit} onClose={() => setEdit(null)} />}
        {confirm && <Confirm {...confirm} onClose={() => setConfirm(null)} />}
      </Suspense>
      <Toast
        title={toast.title}
        description={toast.description}
        open={toast.open}
        onOpenChange={(open) => setToast((old) => ({ ...old, open }))}
      />
    </ShellContext>
  );
}

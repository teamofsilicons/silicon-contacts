import {
  createContext,
  useContext,
  useEffect,
  useOptimistic,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { Switch } from "@teamofsilicons/silicon-ui/switch";
import { ChevronRight } from "lucide-react";
import { at, type Account, type Contact } from "./api";

export type Confirmation = {
  title: string;
  body: string;
  action: string;
  run: () => Promise<unknown>;
};
type Shell = {
  navigate: (path: string) => void;
  notify: (title: string, description?: string) => void;
  /** Runs a change, loads what it changed, and says so when it fails. Resolves to whether it worked. */
  act: (change: () => Promise<unknown>) => Promise<boolean>;
  edit: (value: Contact | Account | "new") => void;
  confirm: (value: Confirmation) => void;
};
export const ShellContext = createContext<Shell>(null!);
export const useShell = () => useContext(ShellContext);

export const message = (error: unknown) =>
  error instanceof Error ? error.message : "Please retry.";

/** Runs one request at a time for a form, tracking busy and error. */
export function useTask() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function run(task: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

/** A Carbon is a circle and a Silicon a square, as in the mark. A photo that fails gives way to the next, then initials. */
export function Avatar({
  account,
  photo,
  name,
  size,
}: {
  account: Account;
  photo?: string | null;
  name?: string | null;
  size?: "small" | "large";
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const src = [photo && `${at.backend}/v1/photos/${photo}`, account.pfp_url].find(
    (source) => source && !failed.includes(source),
  );
  useEffect(() => setFailed([]), [photo, account.pfp_url]);
  return (
    <span className="avatar" data-kind={account.kind} data-size={size} aria-hidden>
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed((sources) => [...sources, src])}
        />
      ) : (
        (name || account.display_name || account.id).slice(0, 2).toUpperCase()
      )}
    </span>
  );
}

/** Someone's name as this account knows them. */
export function Name({
  name,
  id,
  blocked,
}: {
  name: string | null | undefined;
  id: string;
  blocked: boolean;
}) {
  return (
    <span data-blocked={blocked || undefined}>
      {name || id}
      {blocked ? " (blocked)" : !name ? " (unsaved)" : ""}
    </span>
  );
}

export function Section({
  title,
  action,
  children,
  note,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  note?: ReactNode;
}) {
  return (
    <section className="section">
      <div className="section-head">
        <h2>{title}</h2>
        {action}
      </div>
      <div className="rows">{children}</div>
      {note && <p className="note">{note}</p>}
    </section>
  );
}

export function Row({
  href,
  lead,
  title,
  detail,
  children,
}: {
  href?: string;
  lead?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  children?: ReactNode;
}) {
  const content = (
    <>
      {lead}
      <span className="row-text">
        <span className="row-title">{title}</span>
        {detail && <span className="row-detail">{detail}</span>}
      </span>
      {children && <span className="row-end">{children}</span>}
      {href && <ChevronRight size={16} className="chevron" aria-hidden />}
    </>
  );
  return href ? (
    <a className="row" href={href}>
      {content}
    </a>
  ) : (
    <div className="row">{content}</div>
  );
}

/** Rows in the shape of a list that is still loading. */
export const Loading = ({ rows = 5 }: { rows?: number }) => (
  <div className="rows" role="status" aria-label="Loading">
    {Array.from({ length: rows }, (_, index) => (
      <div className="row skeleton" key={index}>
        <span />
        <span />
      </div>
    ))}
  </div>
);

/** A switch that moves at once and goes back if the change fails. */
export function Toggle({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => Promise<unknown>;
}) {
  const [shown, show] = useOptimistic(checked),
    [pending, start] = useTransition();
  return (
    <Switch
      aria-label={label}
      checked={shown}
      disabled={disabled}
      aria-busy={pending}
      onCheckedChange={(next) =>
        start(async () => {
          show(next);
          await onChange(next);
        })
      }
    />
  );
}

const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }),
  year = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }),
  time = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
export const clock = (seconds: number) => time.format(seconds * 1000);
export function dayName(seconds: number) {
  const date = new Date(seconds * 1000),
    today = new Date(),
    yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return (date.getFullYear() === today.getFullYear() ? day : year).format(date);
}

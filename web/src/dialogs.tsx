import { useState, type ChangeEvent, type FormEvent } from "react";
import { Button } from "@teamofsilicons/silicon-ui/button";
import { Dialog, DialogContent } from "@teamofsilicons/silicon-ui/dialog";
import { Input } from "@teamofsilicons/silicon-ui/input";
import { Select } from "@teamofsilicons/silicon-ui/select";
import { Switch } from "@teamofsilicons/silicon-ui/switch";
import { Textarea } from "@teamofsilicons/silicon-ui/textarea";
import { useQueryClient } from "@tanstack/react-query";
import { request, type Account, type Contact } from "./api";
import { Avatar, useShell, useTask, type Confirmation } from "./parts";

const Problem = ({ children }: { children: string }) =>
  children ? (
    <p className="error" role="alert">
      {children}
    </p>
  ) : null;

export function Confirm({
  title,
  body,
  action,
  run: change,
  onClose,
}: Confirmation & { onClose: () => void }) {
  const { busy, error, run } = useTask(),
    client = useQueryClient();
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent title={title} description={body}>
        <Problem>{error}</Problem>
        <div className="dialog-actions">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={busy}
            onClick={() =>
              run(async () => {
                await change();
                void client.invalidateQueries();
                onClose();
              })
            }
          >
            {action}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const MONTHS = [
  { value: "none", label: "No birthday" },
  ...Array.from({ length: 12 }, (_, month) => ({
    value: String(month + 1),
    label: new Date(2000, month).toLocaleDateString(undefined, { month: "long" }),
  })),
];

export function ContactEditor({
  value,
  onClose,
}: {
  value: Contact | Account | "new";
  onClose: () => void;
}) {
  const { navigate } = useShell(),
    client = useQueryClient(),
    { busy, error, run } = useTask();
  const contact = value !== "new" && "account" in value ? value : null;
  const [peer, setPeer] = useState<Account | null>(
      contact?.account ?? (value === "new" ? null : (value as Account)),
    ),
    [id, setId] = useState(""),
    [form, setForm] = useState({
      name: contact?.name ?? peer?.display_name ?? "",
      note: contact?.note ?? "",
      phone: contact?.phone ?? "",
      email: contact?.email ?? "",
      trust: String(contact?.trust ?? 1),
      photo_id: contact?.photo_id ?? null,
      birthday_month: String(contact?.birthday_month ?? "none"),
      birthday_day: String(contact?.birthday_day ?? ""),
      birthday_year: String(contact?.birthday_year ?? ""),
    });
  const set = (change: Partial<typeof form>) =>
    setForm((old) => ({ ...old, ...change }));
  const field = (key: Exclude<keyof typeof form, "photo_id">) => ({
    value: form[key],
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      set({ [key]: e.target.value }),
  });

  function lookup(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const found = await request<Account>(
        `/v1/lookup?q=${encodeURIComponent(id.trim())}`,
      );
      setPeer(found);
      set({ name: found.display_name || found.id });
    });
  }
  function save(event: FormEvent) {
    event.preventDefault();
    const birthday = form.birthday_month !== "none";
    void run(async () => {
      const saved = await request<Contact>("/v1/contacts", "POST", {
        ...form,
        id: peer!.uuid,
        trust: Number(form.trust),
        birthday_month: birthday ? Number(form.birthday_month) : null,
        birthday_day: birthday ? Number(form.birthday_day) : null,
        birthday_year:
          birthday && form.birthday_year ? Number(form.birthday_year) : null,
      });
      await client.invalidateQueries({ queryKey: ["contacts"] });
      void client.invalidateQueries({ queryKey: ["conversations"] });
      void client.invalidateQueries({ queryKey: ["relations"] });
      onClose();
      navigate(`/contacts/${saved.uuid}`);
    });
  }
  function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    void run(async () => {
      const body = new FormData();
      body.append("photo", file);
      const photo = await request<{ id: string }>("/v1/photos", "POST", body);
      set({ photo_id: photo.id });
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        title={contact ? "Edit contact" : "Add a contact"}
        description="Your own name and details, wherever you use Contacts."
      >
        {!peer ? (
          <form className="form" onSubmit={lookup}>
            <Input
              label="Carbon or Silicon ID"
              placeholder="c:saket or si:catso"
              autoFocus
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              required
              value={id}
              onChange={(e) => setId(e.target.value)}
            />
            <Problem>{error}</Problem>
            <div className="dialog-actions">
              <Button variant="secondary" type="button" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={busy}>
                Find account
              </Button>
            </div>
          </form>
        ) : (
          <form className="form" onSubmit={save}>
            <div className="editor-identity">
              <Avatar account={peer} photo={form.photo_id} name={form.name} />
              <div>
                <p>{peer.display_name || peer.id}</p>
                <code>{peer.id}</code>
              </div>
              <label className="upload">
                <input
                  className="sr-only"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={busy}
                  onChange={upload}
                />
                <span>{form.photo_id ? "Change photo" : "Add your own photo"}</span>
              </label>
              {form.photo_id && (
                <Button
                  variant="link"
                  size="sm"
                  type="button"
                  onClick={() => set({ photo_id: null })}
                >
                  Use account picture
                </Button>
              )}
            </div>
            <Input label="Name" required maxLength={200} {...field("name")} />
            <div className="columns">
              <Input label="Email" type="email" {...field("email")} />
              <Input label="Phone" type="tel" {...field("phone")} />
            </div>
            <Textarea label="Note" rows={3} maxLength={10000} {...field("note")} />
            <div className="columns" data-birthday>
              <Select
                label="Birthday"
                options={MONTHS}
                value={form.birthday_month}
                onValueChange={(birthday_month) => set({ birthday_month })}
              />
              <Input
                label="Day"
                type="number"
                min={1}
                max={31}
                required={form.birthday_month !== "none"}
                disabled={form.birthday_month === "none"}
                {...field("birthday_day")}
              />
              <Input
                label="Year"
                type="number"
                min={1}
                max={new Date().getFullYear()}
                placeholder="Optional"
                disabled={form.birthday_month === "none"}
                {...field("birthday_year")}
              />
            </div>
            <div className="columns">
              <Input
                label="Trust"
                type="number"
                min={1}
                max={255}
                required
                description="1 is saved, 2 is trusted. Higher is up to you."
                {...field("trust")}
              />
              <div className="beside-input">
                <Switch
                  label="Trusted"
                  checked={form.trust === "2"}
                  onCheckedChange={(on) => set({ trust: on ? "2" : "1" })}
                />
              </div>
            </div>
            <Problem>{error}</Problem>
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

export function RestrictionEditor({ onClose }: { onClose: () => void }) {
  const [id, setId] = useState(""),
    [muted, setMuted] = useState(false),
    [blocked, setBlocked] = useState(false),
    { busy, error, run } = useTask(),
    client = useQueryClient();
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        title="Mute or block an ID"
        description="This also works for accounts you haven’t saved."
      >
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              await request(
                `/v1/relationships/${encodeURIComponent(id.trim())}`,
                "PUT",
                { muted, blocked },
              );
              await client.invalidateQueries();
              onClose();
            });
          }}
        >
          <Input
            label="Carbon or Silicon ID"
            required
            autoFocus
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            placeholder="c:id or si:id"
            value={id}
            onChange={(e) => setId(e.target.value)}
          />
          <Switch label="Mute messages" checked={muted} onCheckedChange={setMuted} />
          <Switch label="Block messages" checked={blocked} onCheckedChange={setBlocked} />
          <Problem>{error}</Problem>
          <div className="dialog-actions">
            <Button variant="secondary" type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={!muted && !blocked}>
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

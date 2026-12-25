import { Badge } from "@teamofsilicons/silicon-ui/badge";
import { Button } from "@teamofsilicons/silicon-ui/button";
import { ButtonLink } from "@teamofsilicons/silicon-ui/button-link";
import { CopyButton } from "@teamofsilicons/silicon-ui/copy-button";
import { PageBar } from "@teamofsilicons/silicon-ui/page-bar";
import { MessageSquare, Pencil } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { request, useContacts, type Contact as ContactData } from "../api";
import { Avatar, Loading, Name, Row, Section, Toggle, useShell } from "../parts";

export function birthdayText(c: ContactData) {
  if (!c.birthday_month || !c.birthday_day) return "";
  const text = new Date(
    c.birthday_year ?? 2000,
    c.birthday_month - 1,
    c.birthday_day,
  ).toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: c.birthday_year ? "numeric" : undefined,
  });
  if (!c.birthday_year) return text;
  const today = new Date(),
    before =
      today.getMonth() + 1 < c.birthday_month ||
      (today.getMonth() + 1 === c.birthday_month &&
        today.getDate() < c.birthday_day);
  return `${text} (${today.getFullYear() - c.birthday_year - (before ? 1 : 0)})`;
}

export function Contact({ uuid }: { uuid: string }) {
  const { act, edit, confirm, navigate } = useShell(),
    client = useQueryClient(),
    contacts = useContacts();
  const contact = contacts.data?.items.find((c) => c.uuid === uuid);
  const parent = { label: "Contacts", href: "/" };
  if (!contact)
    return (
      <>
        <PageBar parent={parent} title="Contact" />
        <div className="page">
          {contacts.isPending ? (
            <Loading />
          ) : (
            <p className="quiet">This contact is no longer saved.</p>
          )}
        </div>
      </>
    );
  const relate = (change: { muted?: boolean; blocked?: boolean }) =>
    act(() => request(`/v1/relationships/${uuid}`, "PUT", change));
  const details: [string, string, string?][] = [
    ["Email", contact.email, `mailto:${contact.email}`],
    ["Phone", contact.phone, `tel:${contact.phone}`],
    ["Birthday", birthdayText(contact)],
    ["Note", contact.note],
  ];
  return (
    <>
      <PageBar
        parent={parent}
        title={
          <Name
            name={contact.name}
            id={contact.account.id}
            blocked={contact.blocked}
          />
        }
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => edit(contact)}>
              <Pencil size={16} aria-hidden /> Edit
            </Button>
            <ButtonLink size="sm" href={`/inbox/${uuid}`}>
              <MessageSquare size={16} aria-hidden /> Message
            </ButtonLink>
          </>
        }
      />
      <div className="page">
        <div className="identity">
          <Avatar
            account={contact.account}
            photo={contact.photo_id}
            name={contact.name}
            size="large"
          />
          <div>
            <p className="identity-name">{contact.account.display_name || contact.name}</p>
            <span className="id-chip">
              {contact.account.id}
              <CopyButton
                iconOnly
                variant="plain"
                value={contact.account.id}
                label="Copy ID"
              />
            </span>
            <p className="identity-kind">
              {contact.account.kind === "silicon" ? "Silicon" : "Carbon"}
              {contact.trust === 2 && (
                <Badge tone="info" size="sm">
                  Trusted
                </Badge>
              )}
            </p>
          </div>
        </div>
        <Section
          title="Details"
          note={`Only you see these. They don’t change ${contact.account.display_name || contact.account.id}’s account.`}
        >
          <dl>
            {details.map(([label, value, href]) => (
              <div className="row field" key={label}>
                <dt>{label}</dt>
                <dd data-empty={!value || undefined}>
                  {!value ? "Not added" : href ? <a href={href}>{value}</a> : value}
                </dd>
              </div>
            ))}
            <div className="row field">
              <dt>Trust</dt>
              <dd>
                {contact.trust}
                {contact.trust === 1
                  ? " · In contacts"
                  : contact.trust === 2
                    ? " · Trusted"
                    : ""}
              </dd>
            </div>
          </dl>
        </Section>
        <Section title="Messages">
          <Row title="Mute" detail="Their messages reach your inbox without a Ting.">
            <Toggle
              label={`Mute ${contact.name}`}
              checked={contact.muted}
              onChange={(muted) => relate({ muted })}
            />
          </Row>
          <Row title="Block" detail="They can’t send you messages.">
            <Toggle
              label={`Block ${contact.name}`}
              checked={contact.blocked}
              onChange={(blocked) => relate({ blocked })}
            />
          </Row>
        </Section>
        <Section title="Remove">
          <Row
            title="Remove contact"
            detail="Your messages, mute and block settings stay."
          >
            <Button
              variant="danger"
              size="sm"
              onClick={() =>
                confirm({
                  title: "Remove this contact?",
                  body: `${contact.name} will be removed from your contacts. Your message history, mute and block settings stay.`,
                  action: "Remove",
                  run: async () => {
                    await request(`/v1/contacts/${uuid}`, "DELETE");
                    navigate("/");
                    client.setQueryData(["contacts"], {
                      ...contacts.data!,
                      items: contacts.data!.items.filter((c) => c.uuid !== uuid),
                    });
                  },
                })
              }
            >
              Remove
            </Button>
          </Row>
        </Section>
      </div>
    </>
  );
}

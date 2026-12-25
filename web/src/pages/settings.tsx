import { lazy, Suspense, useState } from "react";
import { Button } from "@teamofsilicons/silicon-ui/button";
import { ButtonLink } from "@teamofsilicons/silicon-ui/button-link";
import { PageBar } from "@teamofsilicons/silicon-ui/page-bar";
import { Plus } from "lucide-react";
import {
  request,
  useContacts,
  useRelations,
  useSettings,
  type Settings as Values,
} from "../api";
import { Avatar, Loading, Name, Row, Section, Toggle, useShell } from "../parts";

const RestrictionEditor = lazy(async () => ({
  default: (await import("../dialogs")).RestrictionEditor,
}));

export function Settings() {
  const { act } = useShell(),
    settings = useSettings(),
    relations = useRelations(),
    contacts = useContacts();
  const [adding, setAdding] = useState(false);
  const set = (change: Partial<Values>) =>
    act(() => request("/v1/settings", "PATCH", change));
  const relate = (
    uuid: string,
    change: { muted?: boolean; blocked?: boolean },
  ) => act(() => request(`/v1/relationships/${uuid}`, "PUT", change));
  return (
    <>
      <PageBar title="Settings" />
      <div className="page">
        <Section title="Messages">
          <Row
            title="Mute people you haven’t saved"
            detail="Their messages reach your inbox without a Ting."
          >
            <Toggle
              label="Mute people you haven’t saved"
              checked={settings.data?.mute_unknown ?? false}
              disabled={!settings.data}
              onChange={(mute_unknown) => set({ mute_unknown })}
            />
          </Row>
          <Row
            title="Only accept messages from contacts"
            detail="Everyone else has to be saved before they can message you."
          >
            <Toggle
              label="Only accept messages from contacts"
              checked={settings.data?.block_unknown ?? false}
              disabled={!settings.data}
              onChange={(block_unknown) => set({ block_unknown })}
            />
          </Row>
        </Section>
        <Section title="Reminders">
          <Row title="Unread messages" detail="A daily Ting with your unread count, at 8 pm." />
          <Row title="Birthdays" detail="A Ting at midnight on a contact’s birthday." />
          <Row
            title="Timezone"
            detail={
              settings.data
                ? `${settings.data.timezone}, from Silicon Accounts`
                : "From Silicon Accounts"
            }
          >
            <ButtonLink
              variant="secondary"
              size="sm"
              href="https://accounts.teamofsilicons.com"
            >
              Change
            </ButtonLink>
          </Row>
        </Section>
        <Section
          title="Muted and blocked"
          action={
            <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>
              <Plus size={16} aria-hidden /> Add an ID
            </Button>
          }
        >
          {relations.isPending ? (
            <Loading rows={2} />
          ) : relations.data?.items.length ? (
            relations.data.items.map((r) => (
              <Row
                key={r.uuid}
                lead={
                  <Avatar
                    account={r.account}
                    name={r.name}
                    photo={
                      contacts.data?.items.find((c) => c.uuid === r.uuid)?.photo_id
                    }
                  />
                }
                title={<Name name={r.name} id={r.account.id} blocked={r.blocked} />}
                detail={r.name && r.account.id}
              >
                <label className="labelled">
                  Mute
                  <Toggle
                    label={`Mute ${r.account.id}`}
                    checked={r.muted}
                    onChange={(muted) => relate(r.uuid, { muted })}
                  />
                </label>
                <label className="labelled">
                  Block
                  <Toggle
                    label={`Block ${r.account.id}`}
                    checked={r.blocked}
                    onChange={(blocked) => relate(r.uuid, { blocked })}
                  />
                </label>
              </Row>
            ))
          ) : (
            <p className="quiet">No one is muted or blocked.</p>
          )}
        </Section>
      </div>
      <Suspense>
        {adding && <RestrictionEditor onClose={() => setAdding(false)} />}
      </Suspense>
    </>
  );
}

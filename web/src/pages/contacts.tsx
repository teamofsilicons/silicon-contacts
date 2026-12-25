import { useState } from "react";
import { Button } from "@teamofsilicons/silicon-ui/button";
import { EmptyState } from "@teamofsilicons/silicon-ui/empty-state";
import { PageBar } from "@teamofsilicons/silicon-ui/page-bar";
import { SearchField } from "@teamofsilicons/silicon-ui/search-field";
import { Tabs, TabsList, TabsTrigger } from "@teamofsilicons/silicon-ui/tabs";
import { BellOff, Plus, ShieldCheck, UsersRound } from "lucide-react";
import { useContacts, type Contact } from "../api";
import { Avatar, Loading, Name, Row, useShell } from "../parts";

const FILTERS: Record<string, (contact: Contact) => boolean> = {
  All: () => true,
  Carbons: (c) => c.account.kind === "carbon",
  Silicons: (c) => c.account.kind === "silicon",
  Trusted: (c) => c.trust === 2,
};

export function Contacts() {
  const { edit } = useShell();
  const { data, isPending } = useContacts();
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("All");
  const list = data?.items ?? [],
    query = search.trim().toLowerCase();
  const shown = list.filter(
    (c) =>
      FILTERS[filter](c) &&
      `${c.name} ${c.account.id} ${c.email} ${c.phone}`
        .toLowerCase()
        .includes(query),
  );
  return (
    <>
      <PageBar
        title="Contacts"
        actions={
          <Button size="sm" onClick={() => edit("new")}>
            <Plus size={16} aria-hidden /> Add contact
          </Button>
        }
      />
      <div className="page">
        {!isPending && !list.length ? (
          <EmptyState
            icon={<UsersRound size={24} aria-hidden />}
            title="Keep your people close"
            description="Save a Carbon or Silicon by their ID. Give them a familiar name, add a note, and find them across your apps."
            action={
              <Button variant="secondary" onClick={() => edit("new")}>
                Add your first contact
              </Button>
            }
          />
        ) : (
          <>
            <div className="toolbar">
              <SearchField
                label="Search contacts"
                hideLabel
                placeholder="Search by name or ID"
                value={search}
                onValueChange={setSearch}
              />
              <Tabs value={filter} onValueChange={setFilter}>
                <TabsList aria-label="Filter contacts">
                  {Object.keys(FILTERS).map((name) => (
                    <TabsTrigger key={name} value={name}>
                      {name}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </div>
            {isPending ? (
              <Loading rows={7} />
            ) : shown.length ? (
              <div className="rows">
                {shown.map((c) => (
                  <Row
                    key={c.uuid}
                    href={`/contacts/${c.uuid}`}
                    lead={
                      <Avatar account={c.account} photo={c.photo_id} name={c.name} />
                    }
                    title={
                      <Name name={c.name} id={c.account.id} blocked={c.blocked} />
                    }
                    detail={c.account.id}
                  >
                    {c.trust === 2 && <ShieldCheck size={16} aria-label="Trusted" />}
                    {c.muted && <BellOff size={16} aria-label="Muted" />}
                  </Row>
                ))}
              </div>
            ) : (
              <p className="quiet">
                {query
                  ? `No contacts match “${search.trim()}”${filter === "All" ? "" : ` in ${filter}`}.`
                  : `No ${filter === "Trusted" ? "trusted contacts" : filter} yet.`}
              </p>
            )}
            {!isPending && (
              <p className="note" role="status">
                {shown.length === list.length
                  ? `${list.length} ${list.length === 1 ? "contact" : "contacts"}`
                  : `${shown.length} of ${list.length} contacts`}
              </p>
            )}
          </>
        )}
      </div>
    </>
  );
}

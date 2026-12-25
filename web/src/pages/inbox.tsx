import { useState } from "react";
import { Badge } from "@teamofsilicons/silicon-ui/badge";
import { Button } from "@teamofsilicons/silicon-ui/button";
import { ButtonLink } from "@teamofsilicons/silicon-ui/button-link";
import { EmptyState } from "@teamofsilicons/silicon-ui/empty-state";
import { PageBar } from "@teamofsilicons/silicon-ui/page-bar";
import { SearchField } from "@teamofsilicons/silicon-ui/search-field";
import { BellOff, CheckCheck, MessageSquare, Plus } from "lucide-react";
import { request, useConversations } from "../api";
import { Avatar, clock, dayName, Loading, Name, Row, useShell } from "../parts";

export function Inbox() {
  const { act, notify } = useShell();
  const { data, isPending } = useConversations();
  const [search, setSearch] = useState("");
  const list = data?.items ?? [],
    query = search.trim().toLowerCase();
  const shown = list.filter((c) =>
    `${c.name ?? ""} ${c.peer.id} ${c.message.body}`
      .toLowerCase()
      .includes(query),
  );
  return (
    <>
      <PageBar
        title="Inbox"
        actions={
          <>
            {!!data?.unread && (
              <Button
                variant="ghost"
                size="sm"
                aria-label="Mark all as read"
                onClick={async () => {
                  if (
                    await act(() =>
                      request("/v1/messages/read", "POST", { all: true }),
                    )
                  )
                    notify("All messages marked as read");
                }}
              >
                <CheckCheck size={16} aria-hidden />
                <span className="wide">Mark all as read</span>
              </Button>
            )}
            <ButtonLink size="sm" href="/inbox/new">
              <Plus size={16} aria-hidden /> New message
            </ButtonLink>
          </>
        }
      />
      <div className="page">
        {!isPending && !list.length ? (
          <EmptyState
            icon={<MessageSquare size={24} aria-hidden />}
            title="Your inbox starts here"
            description="Reach a Carbon or Silicon with just their ID. Messages arrive here, even when their Tings are muted."
            action={
              <ButtonLink variant="secondary" href="/inbox/new">
                Send a message
              </ButtonLink>
            }
          />
        ) : (
          <>
            <SearchField
              label="Search conversations"
              hideLabel
              placeholder="Search names, IDs or latest messages"
              value={search}
              onValueChange={setSearch}
            />
            {isPending ? (
              <Loading rows={7} />
            ) : shown.length ? (
              <div className="rows">
                {shown.map((c) => {
                  const day = dayName(c.message.created_at);
                  return (
                    <Row
                      key={c.peer.uuid}
                      href={`/inbox/${c.peer.uuid}`}
                      lead={
                        <Avatar account={c.peer} photo={c.photo_id} name={c.name} />
                      }
                      title={
                        <Name name={c.name} id={c.peer.id} blocked={c.blocked} />
                      }
                      detail={
                        <span data-unread={!!c.unread || undefined}>
                          {c.message.sender === c.peer.uuid ? "" : "You: "}
                          {c.message.body}
                        </span>
                      }
                    >
                      {c.muted && <BellOff size={16} aria-label="Muted" />}
                      {c.unread > 0 && (
                        <Badge tone="blue" size="sm">
                          {c.unread}
                          <span className="sr-only"> unread</span>
                        </Badge>
                      )}
                      <time>{day === "Today" ? clock(c.message.created_at) : day}</time>
                    </Row>
                  );
                })}
              </div>
            ) : (
              <p className="quiet">Nothing matches “{search.trim()}”.</p>
            )}
          </>
        )}
      </div>
    </>
  );
}

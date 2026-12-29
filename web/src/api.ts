import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
/** The addresses this page was sent with. See `server/endpoints.ts`. */
export const at = document.getElementById("root")!.dataset as {
  backend: string;
  accounts: string;
  developers: string;
};
export type Account = {
  uuid: string;
  id: string;
  kind: "carbon" | "silicon";
  display_name: string;
  pfp_url?: string;
  timezone?: string;
};
export type Contact = {
  uuid: string;
  account: Account;
  name: string;
  note: string;
  phone: string;
  email: string;
  photo_id: string | null;
  birthday_month: number | null;
  birthday_day: number | null;
  birthday_year: number | null;
  trust: number;
  muted: boolean;
  blocked: boolean;
};
export type Message = {
  id: string;
  sender: string;
  recipient: string;
  body: string;
  created_at: number;
  read_at: number | null;
};
/** Everyone this account has exchanged messages with, by latest message. */
export type Conversation = {
  peer: Account;
  name: string | null;
  photo_id: string | null;
  muted: boolean;
  blocked: boolean;
  unread: number;
  message: Pick<Message, "id" | "sender" | "body" | "created_at">;
};
export type Relation = {
  uuid: string;
  account: Account;
  name: string | null;
  muted: boolean;
  blocked: boolean;
};
export type Settings = {
  mute_unknown: boolean;
  block_unknown: boolean;
  timezone: string;
};
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
  key?: string,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined && !(body instanceof FormData))
    headers["Content-Type"] = "application/json";
  if (key) headers["Idempotency-Key"] = key;
  const response = await fetch(at.backend + path, {
    method,
    headers,
    credentials: "include",
    body:
      body === undefined
        ? undefined
        : body instanceof FormData
          ? body
          : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new ApiError(
      response.status,
      data.error?.code ?? "request_failed",
      data.error?.message ??
        `Request failed (${response.status}). Please retry.`,
    );
  return data;
}
export async function every<T>(
  path: string,
): Promise<{ items: T[]; unread: number }> {
  const items: T[] = [];
  let offset = 0,
    unread = 0;
  for (;;) {
    const r = await request<{ items: T[]; total: number; unread?: number }>(
      `${path}${path.includes("?") ? "&" : "?"}limit=200&offset=${offset}`,
    );
    items.push(...r.items);
    unread = r.unread ?? unread;
    offset += r.items.length;
    if (offset >= r.total || !r.items.length) break;
  }
  return { items, unread };
}
const retry = (n: number, e: Error) =>
  !(e instanceof ApiError && e.status < 500) && n < 2;
export const useMe = () =>
  useQuery({
    queryKey: ["me"],
    queryFn: () => request<{ account: Account }>("/v1/me"),
    retry,
    staleTime: 30_000,
  });
export const useContacts = () =>
  useQuery({
    queryKey: ["contacts"],
    queryFn: () => every<Contact>("/v1/contacts"),
    retry,
    staleTime: 30_000,
  });
/** The app's one poll: a small summary, however long the history is. */
export const useConversations = () =>
  useQuery({
    queryKey: ["conversations"],
    queryFn: () => every<Conversation>("/v1/conversations"),
    retry,
    refetchInterval: 5000,
  });
const PAGE = 50;
/** One conversation, newest first. */
export const useMessages = (peer: string) =>
  useInfiniteQuery({
    queryKey: ["messages", peer],
    queryFn: ({ pageParam }) =>
      request<{ items: Message[]; total: number; offset: number }>(
        `/v1/messages?peer=${encodeURIComponent(peer)}&limit=${PAGE}&offset=${pageParam}`,
      ),
    initialPageParam: 0,
    getNextPageParam: (page) =>
      page.offset + page.items.length < page.total
        ? page.offset + PAGE
        : undefined,
    retry,
  });
export const useRelations = () =>
  useQuery({
    queryKey: ["relations"],
    queryFn: () => request<{ items: Relation[] }>("/v1/relationships"),
    retry,
  });
export const useSettings = () =>
  useQuery({
    queryKey: ["settings"],
    queryFn: () => request<Settings>("/v1/settings"),
    retry,
  });

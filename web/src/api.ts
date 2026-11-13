import { useQuery } from "@tanstack/react-query";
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
  peer: Account;
  name: string | null;
  muted: boolean;
  blocked: boolean;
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
  const response = await fetch(path, {
    method,
    headers,
    credentials: "same-origin",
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
export const useMe = () =>
  useQuery({
    queryKey: ["me"],
    queryFn: () => request<{ account: Account }>("/v1/me"),
    retry: (n, e) => !(e instanceof ApiError && e.status === 401) && n < 2,
    staleTime: 30000,
  });
export const useContacts = (enabled: boolean) =>
  useQuery({
    queryKey: ["contacts"],
    queryFn: () => every<Contact>("/v1/contacts"),
    enabled,
  });
export const useMessages = (enabled: boolean) =>
  useQuery({
    queryKey: ["messages"],
    queryFn: () => every<Message>("/v1/messages"),
    enabled,
    refetchInterval: 5000,
  });
export const useRelations = (enabled: boolean) =>
  useQuery({
    queryKey: ["relations"],
    queryFn: () => request<{ items: Relation[] }>("/v1/relationships"),
    enabled,
  });
export const useSettings = (enabled: boolean) =>
  useQuery({
    queryKey: ["settings"],
    queryFn: () => request<Settings>("/v1/settings"),
    enabled,
  });

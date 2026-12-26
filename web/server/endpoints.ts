/**
 * Every Team of Silicons address the website uses, and the environment variable that changes it.
 * Read when a page is requested, so one build works anywhere. The service and the CLI keep their
 * own list in `crates/client/src/endpoints.rs`.
 */
const ADDRESSES = {
  contacts: ["SILICON_CONTACTS_URL", "https://contacts.teamofsilicons.com"],
  backend: ["SILICON_CONTACTS_BACKEND_URL", "https://backend.contacts.teamofsilicons.com"],
  // Pages that a person opens.
  accounts: ["SILICON_ACCOUNTS_URL", "https://accounts.teamofsilicons.com"],
  apps: ["SILICON_APPS_URL", "https://apps.teamofsilicons.com"],
  developers: ["SILICON_DEVELOPERS_URL", "https://developers.teamofsilicons.com"],
  www: ["SILICON_WWW_URL", "https://teamofsilicons.com"],
} as const;
export type Endpoints = Record<keyof typeof ADDRESSES, string>;

/** A bare HTTPS address. Only this computer may use plain HTTP. */
function origin(name: string, value: string): string {
  const url = URL.canParse(value) ? new URL(value) : null,
    local = /^(localhost|127\.0\.0\.1|\[::1\]|.+\.localhost)$/.test(url?.hostname ?? "");
  if (
    !url ||
    !(url.protocol === "https:" || (url.protocol === "http:" && local)) ||
    url.href !== `${url.origin}/`
  )
    throw new Error(`${name} must be an address such as https://backend.example.com, without a path.`);
  return url.origin;
}
export const endpoints = (env = process.env) =>
  Object.fromEntries(
    Object.entries(ADDRESSES).map(([key, [name, usual]]) => [key, origin(name, env[name] ?? usual)]),
  ) as Endpoints;

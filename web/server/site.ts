/**
 * The website's own server code. On Vercel each file in `api` runs one of these functions;
 * `vite.config.ts` runs the same ones on this computer.
 */
import { readFile } from "node:fs/promises";
import { endpoints } from "./endpoints.js";

/**
 * Says that this browser has signed in, so the app is sent instead of the landing page. It proves
 * nothing: the session cookie belongs to the backend's address and is never seen here.
 */
const MARK = "sc_signed_in";
const cookie = (name: string, value: string, age: number) =>
  `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${
    endpoints().contacts.startsWith("https:") ? "; Secure" : ""
  }`;
const has = (request: Request, name: string) =>
  (request.headers.get("cookie") ?? "").split(/;\s*/).some((c) => c.startsWith(`${name}=`));
const send = (location: string, ...cookies: string[]) =>
  new Response(null, {
    status: 303,
    headers: [
      ["location", location],
      ["cache-control", "no-store"],
      ...cookies.map((c): [string, string] => ["set-cookie", c]),
    ],
  });

export const signIn = (request: Request) => {
  const signup = new URL(request.url, "http://localhost").searchParams.get("intent") === "signup";
  return send(`${endpoints().backend}/auth/start${signup ? "?intent=signup" : ""}`);
};
/** The backend sends a browser here once it holds a session. */
export const signedIn = () => send("/", cookie(MARK, "1", 77_760_000));
export const signedOut = () => send("/", cookie(MARK, "", 0));
/**
 * A built file from an earlier release, or a call meant for the backend. Neither may be answered
 * with a page, which a program could take for success.
 */
export const missing = () =>
  new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });

const built = (name: string) => readFile(new URL(`../html/${name}`, import.meta.url), "utf8");
/** Every page of the app is one document, and so is every page for a browser that is signed out. */
export async function page(request: Request, read = built): Promise<Response> {
  const at = endpoints(),
    app = has(request, MARK),
    html = await read(app ? "index.html" : "landing.html"),
    headers = new Headers({
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "x-frame-options": "DENY",
      // Code loads only from this address, and data only from the backend. Account pictures may be
      // remote. Inline styles stay allowed because the dialog components inject them.
      "content-security-policy":
        `default-src 'self'; connect-src ${at.backend}; img-src 'self' https: data: ${at.backend}; ` +
        "style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; " +
        "frame-ancestors 'none'; form-action 'self'",
    });
  if (app) headers.set("link", `<${at.backend}>; rel=preconnect; crossorigin=use-credentials`);
  // Pages and backend once shared this address, so an old browser still sends its session here.
  if (at.contacts.startsWith("https:") && has(request, "sc_session"))
    headers.append("set-cookie", cookie("sc_session", "", 0));
  return new Response(
    html.replace(/\{\{(\w+)\}\}/g, (_, name: keyof typeof at) => at[name]),
    { headers },
  );
}

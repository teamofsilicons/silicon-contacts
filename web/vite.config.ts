import { mkdir, readFile, rename } from "node:fs/promises";
import { Readable } from "node:stream";
import { defineConfig, type Connect, type Plugin } from "vite";
import { missing, page, signedIn, signedOut, signIn } from "./server/site.js";

const FUNCTIONS: Record<string, (request: Request) => Response> = {
  "/api/sign-in": signIn,
  "/api/signed-in": signedIn,
  "/api/signed-out": signedOut,
};
/** Runs the site's server code here the way `vercel.json` has Vercel run it. */
function site(): Plugin {
  // Without settings, work against the backend on this computer.
  const local = () => {
    process.env.SILICON_CONTACTS_URL ??= "http://contacts.localhost:8799";
    process.env.SILICON_CONTACTS_BACKEND_URL ??= "http://backend.contacts.localhost:8798";
  };
  const serve =
    (pages: (request: Request) => Promise<Response>): Connect.NextHandleFunction =>
    async (req, res, next) => {
      const url = new URL(req.url!, `http://${req.headers.host}`),
        request = new Request(url, { headers: req.headers as Record<string, string> });
      if (/^\/(assets|fonts|docs|src|node_modules|@.*)\//.test(url.pathname) || url.pathname.includes("."))
        return next();
      try {
        const other = /^\/(api|v1|auth)\//.test(url.pathname) ? missing : pages,
          response = await (FUNCTIONS[url.pathname] ?? other)(request);
        res.writeHead(response.status, [...response.headers].flat());
        if (response.body) Readable.fromWeb(response.body as never).pipe(res);
        else res.end();
      } catch (error) {
        next(error);
      }
    };
  return {
    name: "contacts-site",
    configureServer(server) {
      local();
      server.middlewares.use(
        serve(async (request) => {
          const response = await page(request, async (name) =>
            server.transformIndexHtml(`/${name}`, await readFile(name, "utf8")),
          );
          // Vite's own code in a development page would break the policy.
          response.headers.delete("content-security-policy");
          return response;
        }),
      );
    },
    configurePreviewServer(server) {
      local();
      server.middlewares.use(serve((request) => page(request)));
      return () => server.middlewares.use((_, res) => {
        const response = missing();
        res.writeHead(response.status, [...response.headers].flat()).end("Not found");
      });
    },
    // Vercel answers with a file before it runs a function, so no page may be among the files.
    async closeBundle() {
      await mkdir("html", { recursive: true });
      for (const name of ["index.html", "landing.html"]) await rename(`dist/${name}`, `html/${name}`);
    },
  };
}
export default defineConfig({
  appType: "mpa",
  plugins: [site()],
  build: {
    rolldownOptions: {
      input: ["index.html", "landing.html"],
      output: {
        // Libraries keep their file, and their place in the browser's cache, when only the app changes.
        codeSplitting: {
          groups: [
            {
              name: "react",
              test: /node_modules\/(react|react-dom|scheduler|framer-motion|motion|motion-dom|@tanstack)\//,
            },
          ],
        },
      },
    },
  },
});

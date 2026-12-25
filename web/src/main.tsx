import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import {
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { ApiError } from "./api";
import { App } from "./app";
import "./base.css";
import "./app.css";

let leaving = false;
/** The server drops an ended session's cookie, so loading the page again shows the signed-out site. */
async function signedOut() {
  if (leaving) return;
  leaving = true;
  const { status } = await fetch("/v1/me");
  if (status !== 401) leaving = false;
  else if (import.meta.env.DEV) location.assign("/landing.html");
  else location.reload();
}
const client = new QueryClient({
  queryCache: new QueryCache({
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) void signedOut();
    },
  }),
});
// A release replaces the split files, so a tab from before it loads the new ones.
addEventListener("vite:preloadError", () => location.reload());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);

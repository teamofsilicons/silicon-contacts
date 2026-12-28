import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import {
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { ApiError, at } from "./api";
import { App } from "./app";
import "./base.css";
import "./app.css";

let leaving = false;
/** The backend drops an ended session's cookie, then the site shows its signed-out pages. */
async function signedOut() {
  if (leaving) return;
  leaving = true;
  const { status } = await fetch(`${at.backend}/v1/me`, { credentials: "include" });
  if (status !== 401) leaving = false;
  else location.assign("/api/signed-out");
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

import { defineConfig } from "vite";
export default defineConfig({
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
  server: {
    proxy: { "/v1": "http://127.0.0.1:8798", "/auth": "http://127.0.0.1:8798" },
  },
});

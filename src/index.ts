import { Hono } from "hono";
import { logger } from "hono/logger";
import { env } from "./env.ts";
import { webhook } from "./webhook.ts";

const app = new Hono();

app.use("*", logger());

// Health check
app.get("/", (c) => {
  return c.json({ status: "ok", service: "github-review-bot" });
});

// Mount webhook routes
app.route("/", webhook);

console.log(`🤖 GitHub Review Bot starting on port ${env.PORT}`);

export default {
  port: env.PORT,
  fetch: app.fetch,
};

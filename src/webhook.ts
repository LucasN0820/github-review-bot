import { Hono } from "hono";
import { env } from "./env.ts";
import { getPRDiff, submitReview } from "./github.ts";
import { reviewDiff } from "./ai.ts";

export const webhook = new Hono();

/**
 * Verify GitHub webhook signature (HMAC SHA-256)
 */
async function verifySignature(
  payload: string,
  signature: string | undefined
): Promise<boolean> {
  if (!signature) return false;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(env.GITHUB_WEBHOOK_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  const digest = `sha256=${Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")}`;

  // Constant-time comparison
  if (digest.length !== signature.length) return false;
  let result = 0;
  for (let i = 0; i < digest.length; i++) {
    result |= digest.charCodeAt(i) ^ signature.charCodeAt(i);
  }
  return result === 0;
}

webhook.post("/webhook", async (c) => {
  const body = await c.req.text();
  const signature = c.req.header("x-hub-signature-256");
  const event = c.req.header("x-github-event");

  console.log(`[Webhook] Received event: ${event}, signature present: ${!!signature}`);

  // Verify signature
  const valid = await verifySignature(body, signature);
  if (!valid) {
    console.warn("[Webhook] Invalid signature, rejecting request");
    return c.json({ error: "Invalid signature" }, 401);
  }

  // Only handle pull_request events
  if (event !== "pull_request") {
    return c.json({ message: `Ignored event: ${event}` }, 200);
  }

  const payload = JSON.parse(body);
  const action: string = payload.action;

  console.log(`[Webhook] PR action: ${action}`);

  // Only review on opened or synchronize (new commits pushed)
  if (action !== "opened" && action !== "synchronize") {
    console.log(`[Webhook] Skipping action: ${action}`);
    return c.json({ message: `Ignored action: ${action}` }, 200);
  }

  const pr = payload.pull_request;
  const repo = payload.repository;
  const owner: string = repo.owner.login;
  const repoName: string = repo.name;
  const pullNumber: number = pr.number;

  console.log(
    `[Webhook] PR #${pullNumber} ${action} on ${owner}/${repoName}: "${pr.title}"`
  );

  // Process review asynchronously - respond to webhook immediately
  processReview(owner, repoName, pullNumber, pr.title, pr.body).catch(
    (err) => {
      console.error(`[Webhook] Review failed for PR #${pullNumber}:`, err);
    }
  );

  return c.json({ message: "Review queued" }, 200);
});

async function processReview(
  owner: string,
  repo: string,
  pullNumber: number,
  prTitle: string,
  prBody: string
): Promise<void> {
  console.log(`[Review] Starting review for ${owner}/${repo}#${pullNumber}`);

  // 1. Get PR diff
  const diff = await getPRDiff(owner, repo, pullNumber);
  if (!diff) {
    console.log("[Review] No diff content, skipping");
    return;
  }

  // 2. Send to Kimi for review
  const comments = await reviewDiff(prTitle, prBody || "", diff);
  if (comments.length === 0) {
    console.log("[Review] No comments from AI, skipping");
    return;
  }

  // 3. Submit review to GitHub
  await submitReview(owner, repo, pullNumber, comments);
  console.log(`[Review] Completed review for ${owner}/${repo}#${pullNumber}`);
}

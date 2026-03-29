import OpenAI from "openai";
import { env } from "./env.ts";
import { SYSTEM_PROMPT, buildUserPrompt } from "./prompt.ts";

const client = new OpenAI({
  apiKey: env.KIMI_API_KEY,
  baseURL: env.KIMI_BASE_URL,
});

export interface ReviewComment {
  path: string;
  line: number;
  body: string;
}

export async function reviewDiff(
  prTitle: string,
  prBody: string,
  diffs: string
): Promise<ReviewComment[]> {
  const userPrompt = buildUserPrompt(prTitle, prBody, diffs);

  console.log(`[AI] Sending review request to ${env.KIMI_MODEL}, diff length: ${diffs.length}`);

  const response = await client.chat.completions.create({
    model: env.KIMI_MODEL,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userPrompt },
    ],
    temperature: 1,
  });

  const content = response.choices[0]?.message?.content?.trim();
  if (!content) {
    console.error("[AI] Empty response from model");
    return [];
  }

  try {
    // Extract JSON array from response (handle possible markdown code blocks)
    const jsonStr = content.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "");
    const comments: ReviewComment[] = JSON.parse(jsonStr);
    console.log(`[AI] Got ${comments.length} review comments`);
    return comments;
  } catch (e) {
    console.error("[AI] Failed to parse response as JSON:", content);
    // Fallback: return raw content as a general comment
    return [{ path: "", line: 0, body: content }];
  }
}

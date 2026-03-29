import { Octokit } from "octokit";
import { env } from "./env.ts";
import type { ReviewComment } from "./ai.ts";

const octokit = new Octokit({ auth: env.GITHUB_TOKEN });

const MAX_DIFF_SIZE = 60000; // characters, to stay within model token limits

interface PullFile {
  filename: string;
  status: string;
  patch?: string;
}

export async function getPRDiff(
  owner: string,
  repo: string,
  pullNumber: number
): Promise<string> {
  const { data: files } = await octokit.rest.pulls.listFiles({
    owner,
    repo,
    pull_number: pullNumber,
    per_page: 100,
  });

  let totalLength = 0;
  const parts: string[] = [];

  for (const file of files as PullFile[]) {
    if (!file.patch) continue; // binary file or too large

    const section = `### ${file.filename} (${file.status})\n\`\`\`diff\n${file.patch}\n\`\`\`\n`;

    if (totalLength + section.length > MAX_DIFF_SIZE) {
      parts.push(`\n...(diff truncated, ${files.length - parts.length} more files omitted)`);
      break;
    }

    parts.push(section);
    totalLength += section.length;
  }

  return parts.join("\n");
}

export async function submitReview(
  owner: string,
  repo: string,
  pullNumber: number,
  comments: ReviewComment[]
): Promise<void> {
  // Separate inline comments from general comments
  const inlineComments = comments.filter((c) => c.path && c.line > 0);
  const generalComments = comments.filter((c) => !c.path || c.line <= 0);

  const body = generalComments.map((c) => c.body).join("\n\n") || undefined;

  if (inlineComments.length === 0 && body) {
    // Only general comments - create a simple review
    await octokit.rest.pulls.createReview({
      owner,
      repo,
      pull_number: pullNumber,
      event: "COMMENT",
      body,
    });
    console.log(`[GitHub] Submitted review with general comment`);
    return;
  }

  // Submit review with inline comments
  await octokit.rest.pulls.createReview({
    owner,
    repo,
    pull_number: pullNumber,
    event: "COMMENT",
    body: body || "🤖 Automated code review by Kimi K2.5",
    comments: inlineComments.map((c) => ({
      path: c.path,
      line: c.line,
      body: c.body,
    })),
  });

  console.log(
    `[GitHub] Submitted review with ${inlineComments.length} inline comments`
  );
}

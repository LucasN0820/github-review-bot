function required(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

export const env = {
  GITHUB_TOKEN: required("GITHUB_TOKEN"),
  GITHUB_WEBHOOK_SECRET: required("GITHUB_WEBHOOK_SECRET"),
  KIMI_API_KEY: required("KIMI_API_KEY"),
  KIMI_BASE_URL: process.env["KIMI_BASE_URL"] || "https://api.moonshot.cn/v1",
  KIMI_MODEL: process.env["KIMI_MODEL"] || "kimi-k2.5",
  PORT: Number(process.env["PORT"] || 3000),
};

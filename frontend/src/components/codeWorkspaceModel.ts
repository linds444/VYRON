export type SourceLanguage = "typescript" | "javascript" | "json";
export type SourceFile = { name: string; language: SourceLanguage; text: string };
export type CompileResult = { diagnostics: { text: string; line?: number; column?: number }[]; output?: string };
export const MAX_SOURCE_BYTES = 128 * 1024;
export const MAX_AI_CHARS = 6_000;
export const DEFAULT_FILE: SourceFile = {
  name: "scratch.ts",
  language: "typescript",
  text: 'function greet(name: string): string {\n  return `Hello, ${name}!`;\n}\n\nconsole.log(greet("VYRON"));\n',
};

export function languageFor(name: string): SourceLanguage | null {
  const ext = name.toLowerCase().split(".").pop();
  switch (ext) {
    case "ts": return "typescript";
    case "js":
    case "mjs": return "javascript";
    case "json": return "json";
    default: return null;
  }
}

export function codeApiUrl(configured: string) {
  // No same-origin dev proxy: an explicit browser-side service URL is required.
  let url: URL;
  try { url = new URL(configured); } catch { throw Error("Set a loopback VYRON API URL before requesting code assistance."); }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.username || url.password || url.search || url.hash
  ) throw Error("Code assistance requires a loopback VYRON service.");
  return url.href.replace(/\/+$/, "") + "/v1/chat/completions";
}

export function parseProposal(content: unknown): string {
  if (typeof content !== "string" || content.length > MAX_SOURCE_BYTES) throw Error("Invalid code proposal.");
  let decoded: unknown;
  try {
    decoded = JSON.parse(content.trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i, "$1"));
  } catch {
    throw Error("The model did not return a complete code proposal. Try a smaller change.");
  }
  const text = (decoded as { source?: unknown } | null)?.source;
  if (typeof text !== "string" || text.length > MAX_SOURCE_BYTES || text.includes("\0")) throw Error("Invalid code proposal.");
  return text.replace(/\r\n?/g, "\n");
}

export function changedLines(previous: string, next: string) {
  const a = previous.split("\n");
  const b = next.split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  return { firstLine: start + 1, removed: a.slice(start, endA), added: b.slice(start, endB) };
}

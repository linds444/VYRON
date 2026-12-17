import { describe, expect, it } from "vitest";
import { compileSource } from "./codeWorkspaceCompiler";
import { changedLines, codeApiUrl, DEFAULT_FILE, MAX_SOURCE_BYTES, parseProposal } from "./codeWorkspaceModel";

describe("local compiler", () => {
  it("transpiles TypeScript without executing source code", () => {
    const text = "const count: number = 1;\nthrow new Error('must not execute');";
    const { output, diagnostics } = compileSource({ ...DEFAULT_FILE, text });
    expect(diagnostics).toEqual([]);
    expect(output).toContain("const count = 1;");
    expect(output).toContain("must not execute");
  });

  it("reports malformed syntax with line and column and withholds the emitted copy", () => {
    const { output, diagnostics } = compileSource({ ...DEFAULT_FILE, text: "const count = 1;\nfunction broken(" });
    expect(output).toBeUndefined();
    expect(diagnostics[0]).toMatchObject({ line: 2, column: 17 });
  });

  it("does not resolve, load, or run imports", () => {
    const text = 'import "./not-present-at-build.ts";';
    const { output, diagnostics } = compileSource({ ...DEFAULT_FILE, text });
    expect(diagnostics).toEqual([]);
    expect(output).toContain(text);
  });

  it("checks JSON only and never rewrites a long integer", () => {
    expect(compileSource({ name: "huge.json", language: "json", text: '{"n":123456789012345678901234567890}' }))
      .toEqual({ diagnostics: [] });
    expect(compileSource({ name: "bad.json", language: "json", text: '{"n": }' }).diagnostics).toHaveLength(1);
  });

  it("enforces a byte limit rather than a character limit", () => {
    expect(compileSource({ ...DEFAULT_FILE, text: "é".repeat(MAX_SOURCE_BYTES) }).diagnostics[0].text)
      .toMatch(/128 KiB/);
  });
});

describe("proposal safety", () => {
  it("rejects non-loopback, lookalike, and authenticated URL forms", () => {
    expect(codeApiUrl("http://127.0.0.1:8000")).toBe("http://127.0.0.1:8000/v1/chat/completions");
    for (const endpoint of ["", "/api", "https://localhost.example.invalid", "https://me@localhost", "https://localhost?q=y", "ftp://127.0.0.1"]) {
      expect(() => codeApiUrl(endpoint)).toThrow(/loopback/);
    }
  });

  it("requires bounded complete proposal data, without interpreting any code", () => {
    expect(parseProposal('{"source":"const revised = 1;"}')).toBe("const revised = 1;");
    expect(parseProposal('```json\n{"source":"a"}\n```')).toBe("a");
    expect(() => parseProposal('{"source":"cut')).toThrow(/complete/);
    expect(() => parseProposal('{"source":null}')).toThrow(/Invalid/);
    expect(() => parseProposal('{"source":"x\\u0000"}')).toThrow(/Invalid/);
  });

  it("shows changed ranges and append, remove, and no-op boundaries", () => {
    expect(changedLines("x\ny\nz", "x\na\nz")).toEqual({ firstLine: 2, removed: ["y"], added: ["a"] });
    expect(changedLines("x", "x\ny")).toEqual({ firstLine: 2, removed: [], added: ["y"] });
    expect(changedLines("x\ny", "x")).toEqual({ firstLine: 2, removed: ["y"], added: [] });
    expect(changedLines("x", "x")).toEqual({ firstLine: 2, removed: [], added: [] });
  });
});

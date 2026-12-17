import ts from "vyron-ts-compiler";
import { MAX_SOURCE_BYTES, type CompileResult, type SourceFile } from "./codeWorkspaceModel";

// Single-file syntax/emit only. No compiler host, no module resolution, and no eval.
export function compileSource(file: SourceFile): CompileResult {
  if (typeof file.text !== "string" || new TextEncoder().encode(file.text).length > MAX_SOURCE_BYTES || file.text.includes("\0")) {
    return { diagnostics: [{ text: "Source must be text and no larger than 128 KiB." }] };
  }

  if (file.language === "json") {
    try {
      JSON.parse(file.text);
      // Validation only: never normalize large numbers via JSON.stringify.
      return { diagnostics: [] };
    } catch {
      return { diagnostics: [{ text: "Invalid JSON syntax." }] };
    }
  }

  if (file.language !== "typescript" && file.language !== "javascript") {
    return { diagnostics: [{ text: "Unsupported source language." }] };
  }
  try {
    const result = ts.transpileModule(file.text, {
      fileName: file.language === "typescript" ? "scratch.ts" : "scratch.js",
      reportDiagnostics: true,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        allowJs: true,
        verbatimModuleSyntax: true,
        newLine: ts.NewLineKind.LineFeed,
      },
    });
    const diagnostics = (result.diagnostics ?? []).slice(0, 100).map((diagnostic) => {
      const loc = diagnostic.file && diagnostic.start !== undefined
        ? diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start)
        : null;
      return {
        text: ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"),
        line: loc ? loc.line + 1 : undefined,
        column: loc ? loc.character + 1 : undefined,
      };
    });
    const hasError = result.diagnostics?.some(({ category }) => category === ts.DiagnosticCategory.Error);
    return { diagnostics, output: hasError ? undefined : result.outputText };
  } catch {
    return { diagnostics: [{ text: "The compiler could not process this source." }] };
  }
}

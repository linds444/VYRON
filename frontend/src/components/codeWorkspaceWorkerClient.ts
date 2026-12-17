import type { SourceFile, CompileResult } from "./codeWorkspaceModel";
export function runWorkbenchCompiler(file: SourceFile, signal: AbortSignal): Promise<CompileResult> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(Error("Compile cancelled."));
    const worker = new Worker(new URL("./codeWorkspace.worker.ts", import.meta.url), { type: "module" });
    function end(error?: string, result?: CompileResult) {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      worker.terminate();
      if (error || !result) reject(Error(error || "No compiler result.")); else resolve(result);
    }
    function abort() { end("Compile cancelled."); }
    const timer = setTimeout(() => end("Compiler timed out."), 10_000);
    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = ({ data }: MessageEvent<CompileResult>) => end(undefined, data);
    worker.onerror = () => end("The local compiler could not start.");
    worker.onmessageerror = () => end("The local compiler returned an unreadable result.");
    try { worker.postMessage(file); } catch { end("The source could not be sent to the compiler."); }
  });
}

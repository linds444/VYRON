import { compileSource } from "./codeWorkspaceCompiler";
import type { SourceFile } from "./codeWorkspaceModel";

self.onmessage = (event: MessageEvent<SourceFile>) => {
  self.postMessage(compileSource(event.data));
};

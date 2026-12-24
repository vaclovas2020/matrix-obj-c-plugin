// The Objective-C plugin for Matrix: runs clangd where the workspace is, for errors,
// completion, hover, go to definition, signature help, formatting and the outline.
import { CLANGD } from "./clangd";
import type { MatrixPluginAPI } from "./matrix";

export function activate(api: MatrixPluginAPI) {
  // Monaco only counts .m files as Objective-C. A Matrix that can't be told more serves
  // those, and opens .mm files as plain text.
  api.languages.register?.({ id: "objective-c", extensions: [".mm"] });
  api.languages.registerServer(CLANGD);
}

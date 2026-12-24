// The part of Matrix's plugin API this plugin uses (docs/plugins.md in the Matrix repository).
// Matrix hands it to activate(); nothing here is bundled from the app.

/** A language server, which Matrix runs where the workspace is. */
export interface ServerSpec {
  id: string;
  /** Shown in the status bar and in messages. */
  name: string;
  /** Monaco's ids of the languages it serves. */
  languages: string[];
  /** The server's language ids by file extension, where they differ from Monaco's. */
  languageIds?: Record<string, string>;
  command: string;
  args?: string[];
  /** Sent with initialize. */
  initializationOptions?: unknown;
  /** How to install it, offered when it isn't found. */
  install?: { command: string; label?: string };
}

/** Files to put in a language. */
export interface LanguageSpec {
  /** Monaco's id of the language. */
  id: string;
  extensions?: string[];
}

export interface MatrixPluginAPI {
  languages: {
    /** Matrix 1.11.0 and older don't have it. */
    register?(language: LanguageSpec): () => void;
    registerServer(server: ServerSpec): () => void;
  };
}

// A small LSP client, to talk to a real clangd as Matrix does.
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

type Message = { id?: number; method?: string; params?: unknown; result?: unknown; error?: { message: string } };
export type Diagnostic = { message: string; severity: number };

export class Server {
  private proc;
  private buf = Buffer.alloc(0);
  private next = 1;
  private pending = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>();
  private diagnostics = new Map<string, Diagnostic[]>();
  private waiting = new Map<string, (d: Diagnostic[]) => void>();
  readonly exited: Promise<number | null>;
  stderr = "";

  constructor(command: string, args: string[], private cwd: string) {
    this.proc = spawn(command, args, { cwd });
    this.proc.stdout.on("data", (d: Buffer) => this.read(d));
    this.proc.stderr.on("data", (d: Buffer) => (this.stderr += d));
    this.exited = new Promise((resolve) => this.proc.on("close", resolve));
    void this.exited.then((code) => {
      for (const p of this.pending.values()) p.reject(new Error(`exited with ${code}: ${this.stderr}`));
    });
  }

  private read(d: Buffer) {
    this.buf = Buffer.concat([this.buf, d]);
    for (;;) {
      const head = this.buf.indexOf("\r\n\r\n");
      if (head < 0) return;
      const start = head + 4;
      const end = start + Number(/Content-Length: (\d+)/i.exec(this.buf.toString("utf8", 0, head))?.[1]);
      if (this.buf.length < end) return;
      const m = JSON.parse(this.buf.toString("utf8", start, end)) as Message;
      this.buf = this.buf.subarray(end);
      if (m.method === "textDocument/publishDiagnostics") {
        const { uri, diagnostics } = m.params as { uri: string; diagnostics: Diagnostic[] };
        this.diagnostics.set(uri, diagnostics);
        this.waiting.get(uri)?.(diagnostics);
      } else if (m.method && m.id !== undefined) this.send({ id: m.id, result: null });
      else if (m.id !== undefined) {
        const p = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) p?.reject(new Error(m.error.message));
        else p?.resolve(m.result as never);
      }
    }
  }

  private send(m: Message) {
    const body = JSON.stringify({ jsonrpc: "2.0", ...m });
    this.proc.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
  }

  request<R>(method: string, params?: unknown): Promise<R> {
    const id = this.next++;
    return new Promise<R>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }

  uri = (file: string) => pathToFileURL(`${this.cwd}/${file}`).href;

  async initialize(initializationOptions: unknown = null) {
    const uri = pathToFileURL(this.cwd).href;
    const r = await this.request<{ capabilities: Record<string, unknown> }>("initialize", {
      processId: null,
      rootUri: uri,
      workspaceFolders: [{ uri, name: "test" }],
      initializationOptions,
      capabilities: { general: { positionEncodings: ["utf-16"] }, textDocument: { definition: { linkSupport: true } } },
    });
    this.send({ method: "initialized", params: {} });
    return r.capabilities;
  }

  /** Opens a file and resolves to the first diagnostics clangd sends for it. */
  open(file: string, languageId: string, text: string): Promise<Diagnostic[]> {
    const uri = this.uri(file);
    const got = new Promise<Diagnostic[]>((resolve) => this.waiting.set(uri, resolve));
    this.send({ method: "textDocument/didOpen", params: { textDocument: { uri, languageId, version: 1, text } } });
    return got;
  }

  async stop() {
    await this.request("shutdown");
    this.send({ method: "exit" });
    return this.exited;
  }

  kill() {
    this.proc.kill("SIGKILL");
  }
}

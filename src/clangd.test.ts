import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activate } from ".";
import { CLANGD, INSTALL, LAUNCHER } from "./clangd";
import type { MatrixPluginAPI } from "./matrix";
import { Server } from "./test/lsp";

let dir: string;
let bin: string;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "matrix-objc-")));
  bin = join(dir, "bin");
  mkdirSync(bin);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Puts a command on the PATH of `run`. */
function stub(name: string, body = `echo ${name} "$@"`) {
  writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
  chmodSync(join(bin, name), 0o755);
}

/** Runs a script as Matrix does, with only the stubs on PATH, and what `path` adds. */
function run(script: string, path = "") {
  const r = spawnSync("/bin/sh", ["-c", script, "clangd", "--log=error"], { env: { PATH: bin + path }, encoding: "utf8" });
  return { code: r.status, out: r.stdout.trim() };
}

it("registers clangd for Objective-C, and .mm files as Objective-C", () => {
  const register = vi.fn<NonNullable<MatrixPluginAPI["languages"]["register"]>>(() => () => {});
  const registerServer = vi.fn<MatrixPluginAPI["languages"]["registerServer"]>(() => () => {});
  activate({ languages: { register, registerServer } });
  expect(register).toHaveBeenCalledExactlyOnceWith({ id: "objective-c", extensions: [".mm"] });
  expect(registerServer).toHaveBeenCalledExactlyOnceWith(CLANGD);
  expect(CLANGD.languages).toEqual(["objective-c"]);
  expect(CLANGD.languageIds).toEqual({ ".mm": "objective-cpp" });
});

it("registers clangd in a Matrix without languages.register", () => {
  const registerServer = vi.fn<MatrixPluginAPI["languages"]["registerServer"]>(() => () => {});
  activate({ languages: { registerServer } });
  expect(registerServer).toHaveBeenCalledExactlyOnceWith(CLANGD);
});

it("has the same version in plugin.json and package.json", () => {
  const version = (f: string) => (JSON.parse(readFileSync(f, "utf8")) as { version: string }).version;
  expect(version("plugin.json")).toBe(version("package.json"));
});

describe("the launcher", () => {
  it("prefers the plain clangd", () => {
    stub("clangd");
    stub("clangd-19");
    expect(run(LAUNCHER)).toEqual({ code: 0, out: "clangd --log=error" });
  });

  it("falls back to the newest versioned one", () => {
    stub("clangd-9");
    stub("clangd-15");
    stub("clangd-18");
    expect(run(LAUNCHER)).toEqual({ code: 0, out: "clangd-18 --log=error" });
  });

  it("exits as a missing command does without any", () => {
    expect(run(LAUNCHER)).toEqual({ code: 127, out: "" });
  });

  it.skipIf(process.platform !== "darwin")("doesn't count a Mac's stub without the Command Line Tools", () => {
    stub("xcode-select", "exit 2");
    expect(run(LAUNCHER, ":/usr/bin").code).toBe(127);
  });
});

describe("the install command", () => {
  it("is one line that any shell takes as one quoted word", () => {
    expect(INSTALL).toMatch(/^sh -c '[^'\\!\n]*'$/);
  });

  it("fits in a line typed into a terminal, which macOS cuts at 1024 bytes", () => {
    // Matrix types "; exit" after it.
    expect(Buffer.byteLength(INSTALL)).toBeLessThan(1000);
  });

  it.each([
    ["apt-get", "apt-get update\napt-get install -y clangd"],
    ["dnf", "dnf install -y clang-tools-extra"],
    ["pacman", "pacman -S --needed clang"],
    ["zypper", "zypper install clang"],
    ["apk", "apk add clang-extra-tools"],
  ])("uses %s, without sudo for root", (manager, out) => {
    stub("sh", 'exec /bin/sh "$@"');
    stub("uname", "echo Linux");
    stub("id", "echo 0");
    stub(manager);
    expect(run(INSTALL)).toEqual({ code: 0, out });
  });

  it("uses sudo for anyone else", () => {
    stub("sh", 'exec /bin/sh "$@"');
    stub("uname", "echo Linux");
    stub("id", "echo 501");
    stub("sudo");
    stub("dnf");
    expect(run(INSTALL).out).toBe("sudo dnf install -y clang-tools-extra");
  });

  it("waits for the Command Line Tools on a Mac", () => {
    stub("sh", 'exec /bin/sh "$@"');
    stub("uname", "echo Darwin");
    stub("id", "echo 501");
    stub("sleep", `: > "${dir}/slept"`);
    stub("xcode-select", `case $1 in --install) echo asked;; -p) [ -e "${dir}/slept" ];; esac`);
    stub("xcrun", "exit 0");
    const r = run(INSTALL);
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/^asked\nWaiting/);
    expect(existsSync(join(dir, "slept"))).toBe(true);
  });

  it("says where to look without a package manager it knows", () => {
    stub("sh", 'exec /bin/sh "$@"');
    stub("uname", "echo Linux");
    stub("id", "echo 0");
    expect(run(INSTALL).code).toBe(1);
  });
});

// ---------- with a real clangd ----------

const HEADER = "#import <Foundation/Foundation.h>\n@interface Greeter : NSObject\n- (NSString *)greet:(NSString *)name;\n@end\n";
const SOURCE = '#import "Greeter.h"\n@implementation Greeter\n- (NSString *)greet:(NSString *)name {\n  return [@"Hi " stringByAppendingString:name];\n}\n@end\n';
const MAIN = '#import "Greeter.h"\nint main(void) {\n  Greeter *g = [Greeter new];\n  NSString *s = [g greet:@"Ada"];\n  return undeclared;\n}\n';
// Objective-C++: a C++ class next to Objective-C.
const MIXED = '#import "Greeter.h"\n#include <string>\nstd::string hi(const std::string &name) {\n  return [[Greeter new] greet:@(name.c_str())].UTF8String;\n}\n';
// What needs ARC and modules.
const ARC = [
  "@import Foundation;",
  "@interface Watcher : NSObject",
  "@property (nonatomic, weak) id target;",
  "@end",
  "@implementation Watcher",
  "- (void)go {",
  "  __weak typeof(self) me = self;",
  "  dispatch_async(dispatch_get_main_queue(), ^{ [me go]; });",
  "}",
  "@end",
  "",
].join("\n");
const MANUAL = "#import <Foundation/Foundation.h>\nvoid f(void) { NSObject *o = [[NSObject alloc] init]; [o release]; }\n";

type Link = { uri?: string; targetUri?: string };

// Apple's frameworks, too: a Linux machine may have clangd, but not those.
const canServe = process.platform === "darwin" && spawnSync("sh", [...CLANGD.args.slice(0, 3), "--version"]).status === 0;

/** Runs clangd in the folder, as Matrix does. */
async function withServer(test: (server: Server, capabilities: Record<string, unknown>) => Promise<void>) {
  const server = new Server(CLANGD.command, CLANGD.args, dir);
  try {
    await test(server, await server.initialize(CLANGD.initializationOptions));
    expect(await server.stop()).toBe(0);
  } finally {
    server.kill();
  }
}

/** Writes a file and opens it; resolves to the messages of its diagnostics. */
async function open(server: Server, file: string, languageId: string, text: string) {
  writeFileSync(join(dir, file), text);
  return (await server.open(file, languageId, text)).map((d) => d.message);
}

describe.skipIf(!canServe)("with a real clangd", { timeout: 60_000 }, () => {
  it("serves a project with a compile_commands.json", async () => {
    const command = (file: string) => ({ directory: dir, file, arguments: ["clang", "-fobjc-arc", "-c", file] });
    writeFileSync(join(dir, "Greeter.h"), HEADER);
    writeFileSync(join(dir, "Greeter.m"), SOURCE);
    writeFileSync(join(dir, "compile_commands.json"), JSON.stringify(["Greeter.m", "main.m", "mixed.mm"].map(command)));
    await withServer(async (server, caps) => {
      const offered = Object.keys(caps).filter((c) => caps[c]);
      expect(offered).toEqual(
        expect.arrayContaining(["completionProvider", "hoverProvider", "signatureHelpProvider", "definitionProvider", "documentFormattingProvider", "documentSymbolProvider"]),
      );

      const errors = await open(server, "main.m", "objective-c", MAIN);
      expect(errors.filter((m) => /undeclared/.test(m))).toHaveLength(1);
      expect(await open(server, "mixed.mm", "objective-cpp", MIXED)).toEqual([]);

      const at = { textDocument: { uri: server.uri("main.m") }, position: { line: 3, character: 20 } };
      // Into a file that isn't open, which the background index finds.
      await vi.waitFor(
        async () => {
          const links = await server.request<Link[]>("textDocument/definition", at);
          expect(links.map((l) => l.targetUri ?? l.uri)).toEqual([server.uri("Greeter.m")]);
        },
        { timeout: 30_000, interval: 250 },
      );
      const completion = await server.request<{ items: { label: string }[] }>("textDocument/completion", { ...at, position: { line: 3, character: 19 } });
      expect(completion.items.map((i) => i.label.trim())).toContainEqual(expect.stringMatching(/^greet:/));
    });
  });

  it("reads files without a compile command as Xcode does, with ARC and modules", () =>
    withServer(async (server) => {
      expect(await open(server, "Watcher.m", "objective-c", ARC)).toEqual([]);
      // Xcode doesn't turn on modules for C++, so `@import` is an error in its builds too.
      expect(await open(server, "Other.mm", "objective-cpp", ARC.replace("@import Foundation;", "#import <Foundation/Foundation.h>"))).toEqual([]);
    }));

  it("lets a compile_flags.txt turn ARC off", async () => {
    writeFileSync(join(dir, "compile_flags.txt"), "-fno-objc-arc\n");
    await withServer(async (server) => {
      expect(await open(server, "manual.m", "objective-c", MANUAL)).toEqual([]);
    });
  });
});

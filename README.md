# Objective-C for Matrix

A [Matrix](https://github.com/vaclovas2020/matrix) plugin for Objective-C and Objective-C++. It
runs [clangd](https://clangd.llvm.org) where the workspace is, on the SSH host when one is
connected, else on this Mac, and adds:

- errors and warnings, also clang-tidy's where the project has a `.clang-tidy`
- completion, hover and signature help
- go to definition, also into files that aren't open
- Format Document, in the project's `.clang-format` style
- the outline (⇧⌘O)

| Files | |
| --- | --- |
| `.m` | Matrix 1.10.0 or later |
| `.mm` | Matrix 1.12.0 or later, whose plugins can add file types; older ones open it as plain text |
| `.h` | Matrix counts headers as C, so the [C/C++ plugin](https://github.com/vaclovas2020/matrix-cpp-plugin) serves them, also those with Objective-C in them. Install both. |

## Install

From the marketplace, on Matrix's Plugins page, once it is listed there. Or build it and pick
the `dist` folder, or the zip, in **Plugins › Install from File…**.

The plugin runs the `clangd` in the login shell's `PATH`, else the newest versioned one, such
as `clangd-18`. When there is none, Matrix offers to install it: the Command Line Tools on a
Mac, else the package of apt, dnf, pacman, zypper or apk, with `sudo` unless you are root.

## Set up a project

A file that only uses its own folder and the Mac's frameworks works as it is: clangd reads it
with ARC and modules on, as in a new Xcode project. For more, such as headers in other folders,
clangd needs to know how the files are compiled. It looks in the folders above a file for one of:

- **`compile_flags.txt`**, with a flag on each line. It replaces the plugin's own flags, so name
  ARC and modules in it too:

  ```
  -fobjc-arc
  -fmodules
  -IInclude
  ```

- **`compile_commands.json`**, also in a `build` folder. CMake writes it with
  `cmake -B build -DCMAKE_EXPORT_COMPILE_COMMANDS=ON`, and `bear -- make` does for Make. Xcode
  doesn't write one by itself.

**Without ARC**: code that calls `retain` and `release` itself shows errors until there is a
`compile_flags.txt` with `-fno-objc-arc`, or a `compile_commands.json`.

**iOS**: UIKit isn't in the Command Line Tools, so this needs Xcode, and a `compile_flags.txt`
that names its SDK, whose path `xcrun --sdk iphonesimulator --show-sdk-path` prints:

```
-fobjc-arc
-fmodules
-target
arm64-apple-ios17.0-simulator
-isysroot
/Applications/Xcode.app/Contents/Developer/Platforms/iPhoneSimulator.platform/Developer/SDKs/iPhoneSimulator.sdk
```

**Go with cgo**: `'_cgo_export.h' file not found` shows because Go only makes that header while
it builds, in a temporary folder. Make one for clangd, again whenever an `//export`ed function
changes, and keep `.cache` in `.gitignore`:

```sh
go tool cgo -objdir .cache/cgo file.go   # the file with the //export comments
find .cache/cgo -type f ! -name _cgo_export.h -delete   # the rest isn't needed
```

Then point a `compile_flags.txt` at it. cgo builds without ARC unless its `CFLAGS` ask for it:

```
-fno-objc-arc
-fmodules
-I.cache/cgo
```

**Linux hosts** have none of Apple's frameworks, and clang refuses ARC there without a runtime
that supports it. A GNUstep project needs a `compile_commands.json`, or a `compile_flags.txt`
with the flags `gnustep-config --objc-flags` prints.

clangd keeps its index of the project in `.cache/clangd`, which belongs in `.gitignore`.

## Develop

```sh
npm install
npm test           # vitest; the tests with a real clangd only run on a Mac that has it
npm run typecheck
npm run lint
npm run build      # dist/: plugin.json and index.js
npm run zip        # objc-<version>.zip
```

`src/clangd.ts` says how clangd is found, started and installed. Matrix does the rest, through
`api.languages.registerServer`.

## Release

Raise `version` in `plugin.json` and `package.json`, then push a tag `v<version>`. The
release workflow tests, builds and publishes a GitHub release with `objc-<version>.zip`
attached, which the marketplace picks up.

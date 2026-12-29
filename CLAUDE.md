# Objective-C for Matrix

A [Matrix](https://github.com/vaclovas2020/matrix) plugin for Objective-C and Objective-C++, written in TypeScript. See `README.md` for what it does and how to build it.

## Editing files

When the `matrix` MCP server's tools are available (`mcp__matrix__*` in Claude Code, where they may have to be loaded with ToolSearch first) and this repo is the workspace open in Matrix, use them for files in this repo instead of the built-in file tools or shell commands, so the editor shows each change at once:

- Read and list: `read_file`, `list_directory`
- Create and change: `create_file`, `create_directory`, `edit_file` for a part of a file, `write_file` for all of it
- Move and delete: `move_path`, `delete_path` (it deletes for good, so check the target first)

They only reach the workspace open in Matrix. Use the usual tools for files outside it, for searching, for `git` and for commands that write files themselves, such as `npm install` or `npm run build`. When the matrix tools aren't available, use the usual tools for everything.

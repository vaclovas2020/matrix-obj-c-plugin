// Packs dist/ into objc-<version>.zip, the file a GitHub release carries for the marketplace.
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";

const { id, version } = JSON.parse(readFileSync("dist/plugin.json", "utf8"));
const name = `${id}-${version}.zip`;
rmSync(name, { force: true });
execFileSync("zip", ["-r", "-X", `../${name}`, "."], { cwd: "dist", stdio: "inherit" });
console.log(name);

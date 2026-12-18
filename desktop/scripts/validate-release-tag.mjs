import { execFileSync } from "node:child_process";

const [tag, revision, packagePath = "desktop/package.json"] = process.argv.slice(2);
try {
  if (!tag?.startsWith("desktop-v") || !revision) throw new Error("Expected a desktop-v tag and a commit");
  const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const commit = git("rev-parse", "--verify", `${revision}^{commit}`);
  git("merge-base", "--is-ancestor", commit, "origin/win-linux");
  const { version } = JSON.parse(git("show", `${commit}:${packagePath}`));
  if (typeof version !== "string" || tag !== `desktop-v${version}`) throw new Error("Tag does not match package version");
  console.log(`Validated ${tag} on origin/win-linux`);
} catch (error) {
  console.error(`Release tag rejected: ${error.message}`);
  process.exitCode = 1;
}

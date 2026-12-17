import { FuseV1Options, getCurrentFuseWire } from "@electron/fuses";

const app = process.argv[2];
if (!app) throw new Error("Pass the packaged Electron executable or app");
const wire = await getCurrentFuseWire(app);
if (wire.version !== "1") throw new Error(`Unsupported fuse version ${wire.version}`);
const expected = {
  RunAsNode: false,
  EnableNodeOptionsEnvironmentVariable: false,
  EnableNodeCliInspectArguments: false,
  EnableEmbeddedAsarIntegrityValidation: true,
  OnlyLoadAppFromAsar: true,
};
for (const [name, enabled] of Object.entries(expected)) {
  const actual = wire[FuseV1Options[name]];
  const wanted = enabled ? 49 : 48;
  if (actual !== wanted) throw new Error(`${name}: expected ${enabled ? "enabled" : "disabled"}, got fuse byte ${actual}`);
  console.log(`${name}: ${enabled ? "enabled" : "disabled"}`);
}

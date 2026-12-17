import { readFileSync, writeFileSync } from "node:fs";
import { name, version } from "../plugin.json";

const paths = [
  ".agents/plugins/marketplace.json",
  ".claude-plugin/plugin.json",
  ".codex-plugin/plugin.json",
];

export function readManifests() {
  return paths.map((path) => {
    const file = new URL(`../${path}`, import.meta.url);
    const manifest = JSON.parse(readFileSync(file, "utf8"));
    const plugin = manifest.plugins
      ? manifest.plugins.find((item: { name: string }) => item.name === name)
      : manifest;
    if (plugin?.name !== name) throw new Error(`${path} 缺少 ${name}`);
    return { path, file, manifest, plugin };
  });
}

if (import.meta.main) {
  for (const { file, manifest, plugin } of readManifests()) {
    if (plugin.version === version) continue;
    plugin.version = version;
    writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n");
  }
}

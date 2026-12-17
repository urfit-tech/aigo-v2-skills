import { expect, test } from "bun:test";
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { version } from "../plugin.json";
import { cliExamples } from "../scripts/cli-examples";
import { readManifests } from "../scripts/sync-version";

const root = resolve(import.meta.dir, "..");
const skills = join(root, "skills");
const links = join(root, ".agents/skills");
const names = readdirSync(skills, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

function localLinks(file: string) {
  const paths = new Set<string>();
  Bun.markdown.render(readFileSync(file, "utf8"), {
    link(text, { href }) {
      const [path] = href.split("#");
      if (path && !URL.canParse(path)) {
        const target = resolve(dirname(file), decodeURIComponent(path));
        expect(existsSync(target), `${file} → ${href}`).toBe(true);
        paths.add(target);
      }
      return text;
    },
  });
  return paths;
}

test("plugin manifests and changelog match plugin.json", () => {
  expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  for (const { path, plugin } of readManifests()) {
    expect(plugin.version, `${path} 請執行 bun scripts/sync-version.ts`).toBe(version);
    if (plugin.source) expect(resolve(root, plugin.source.path)).toBe(root);
    else expect(resolve(root, plugin.skills)).toBe(skills);
  }
  const changelog = readFileSync(join(root, "CHANGELOG.md"), "utf8");
  expect(changelog.match(/^## (\S+)/m)?.[1]).toBe(version);
});

test("maintenance and scenario links resolve", () => {
  localLinks(join(root, "AGENTS.md"));
  localLinks(join(root, "tests/scenarios.md"));
});

test("CLI checks include optional deployment flags assembled in Bash", () => {
  const path = join(skills, "aigo-cli/examples/ci-worker-deploy.sh");
  const deploy = cliExamples(path).find(({ command }) => command.startsWith("aigo deploy "));
  expect(deploy?.checkFlags).toBe(true);
  expect(deploy?.command.split(" ")).toEqual(
    expect.arrayContaining(["--project", "-c", "--route-host", "--access-gated", "--secret"]),
  );
});

test("README and agent discovery cover the installed skills", () => {
  expect(names.length).toBeGreaterThan(0);
  expect(readdirSync(links).sort()).toEqual(names);
  const listed = localLinks(join(root, "README.md"));
  for (const name of names) {
    expect(listed).toContain(join(skills, name, "SKILL.md"));
    const link = join(links, name);
    const target =
      process.platform === "win32" && !lstatSync(link).isSymbolicLink()
        ? readFileSync(link, "utf8")
        : readlinkSync(link);
    expect(target.replaceAll(sep, "/"), name).toBe(`../../skills/${name}`);
  }
});

for (const name of names) {
  const dir = join(skills, name);
  const entry = join(dir, "SKILL.md");

  test(`${name} has a usable name and description`, () => {
    const text = readFileSync(entry, "utf8");
    const header = text.match(/^---\n([\s\S]+?)\n---\n/);
    if (!header) throw new Error(`${entry} 缺少 YAML frontmatter`);
    expect(Bun.YAML.parse(header[1])).toMatchObject({
      name,
      description: expect.stringMatching(/\S/),
    });
  });

  test(`${name} links to its own references and examples`, () => {
    const linked = localLinks(entry);
    const targets = new Set(linked);
    for (const ref of new Bun.Glob("references/**/*.md").scanSync({ cwd: dir })) {
      const path = join(dir, ref);
      expect(linked, entry).toContain(path);
      for (const target of localLinks(path)) targets.add(target);
    }
    for (const path of targets) expect(path.startsWith(dir + sep), path).toBe(true);
    for (const example of new Bun.Glob("examples/*").scanSync({ cwd: dir, onlyFiles: false })) {
      const path = join(dir, example);
      expect(
        [...targets].some((link) => link === path || link.startsWith(path + sep)),
        path,
      ).toBe(true);
    }
  });
}

for (const file of new Bun.Glob("skills/*/examples/**/*.toml").scanSync(root)) {
  test(`${file} parses and references existing files`, () => {
    const path = join(root, file);
    const config = Bun.TOML.parse(readFileSync(path, "utf8")) as {
      main?: string;
      assets?: { directory: string };
      workers?: { wrangler_toml: string }[];
    };
    for (const worker of config.workers ?? []) Bun.TOML.parse(worker.wrangler_toml);
    for (const ref of [config.main, config.assets?.directory]) {
      if (ref) expect(existsSync(join(dirname(path), ref)), ref).toBe(true);
    }
  });
}

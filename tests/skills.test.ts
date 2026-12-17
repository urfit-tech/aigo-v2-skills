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

test("installer previews and writes use the same explicit bundle directory", () => {
  const commands = cliExamples(join(skills, "aigo-install/SKILL.md"))
    .filter(({ command, checkFlags }) => checkFlags && command.startsWith("aigo-install install "))
    .map(({ command }) => command);
  const previews = commands.filter((command) => command.endsWith(" --dry-run"));
  const writes = commands.filter((command) => !previews.includes(command));
  expect(writes.length).toBeGreaterThan(0);
  for (const command of writes) {
    expect(command).toMatch(/ --output-dir \S+/);
  }
  expect(previews).toEqual(writes.map((command) => command + " --dry-run"));
});

test("passkey sign-in guides work without a password or browser launcher", () => {
  for (const path of ["aigo/SKILL.md", "aigo-cli/SKILL.md", "aigo-getting-started/references/sign-in.md"]) {
    const guide = readFileSync(join(skills, path), "utf8");
    expect(guide, path).toMatch(/^\s*aigo login --passkey --email dev@example\.com\s*$/m);
    expect(guide, path).toContain("--no-browser");
    expect(guide, path).toContain("aigo auth whoami");
  }
});

test("standalone remote workflows keep the confirmed control plane across commands", () => {
  for (const name of names) {
    const entry = readFileSync(join(skills, name, "SKILL.md"), "utf8");
    const target = entry.search(/^\s*export AIGO_API_URL=['"]https:\/\//m);
    const firstCall = entry.search(/^\s*aigo (?:auth whoami|doctor --context|bootstrap|login)\b/m);
    expect(target, name).toBeGreaterThanOrEqual(0);
    expect(firstCall, name).toBeGreaterThan(target);
    expect(entry, name).not.toMatch(/^\s*aigo --api-url /m);
  }
  for (const file of ["install-cli", "sign-in"]) {
    const reference = readFileSync(
      join(skills, "aigo-getting-started/references", file + ".md"),
      "utf8",
    );
    expect(reference).toContain("AIGO_API_URL");
    expect(reference).not.toContain("$api_url");
  }
});

test("hybrid blueprint is suitable for a fresh project with single-writer storage", () => {
  const path = join(skills, "aigo-worker-vs-service/examples/hybrid-project-blueprint/aigo.toml");
  const blueprint = Bun.TOML.parse(readFileSync(path, "utf8")) as {
    databases: { engine: string; version: string; backup_schedule_cron?: string }[];
    services: { replicas: number; volumes?: unknown[] }[];
  };
  expect(blueprint.databases.find((db) => db.engine === "valkey")?.version).toBe("8.0");
  const postgres = blueprint.databases.find((db) => db.engine === "postgres");
  expect(postgres).toBeDefined();
  expect(postgres?.backup_schedule_cron).toBeUndefined();
  for (const service of blueprint.services) {
    if (service.volumes?.length) expect(service.replicas).toBe(1);
  }
});

test("Pyodide bundle rules include the runtime files, Python sources and action", () => {
  const dir = join(skills, "aigo-custom-app-migration/examples/compat-pyodide-bridge");
  const manifest = Bun.TOML.parse(readFileSync(join(dir, "wrangler.toml"), "utf8")) as {
    rules: { type: string; globs: string[] }[];
  };
  expect(manifest).toMatchObject({ find_additional_modules: true, base_dir: "." });
  const files = {
    "src/python-thread.mjs": "ESModule",
    "src/python-bootstrap.py": "Text",
    "actions/sync_report.py": "Text",
    "python/pyodide/pyodide.mjs": "ESModule",
    "python/pyodide/pyodide.asm.mjs": "ESModule",
    "python/pyodide/pyodide.asm.wasm": "Data",
    "python/pyodide/pyodide-lock.json": "Text",
    "python/pyodide/python_stdlib.zip": "Data",
  };
  for (const [file, type] of Object.entries(files)) {
    const match = manifest.rules.find((rule) =>
      rule.globs.some((glob) => new Bun.Glob(glob).match(file)),
    );
    expect(match?.type, file).toBe(type);
  }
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

test("embedded guides keep operator commands separate from client API bootstrap", () => {
  const client = readFileSync(join(skills, "aigo/SKILL.md"), "utf8");
  expect(client).not.toMatch(/aigo-install|kubectl|kubeconfig/);
  const examples = cliExamples(join(skills, "aigo-install/SKILL.md"));
  const commands = examples.map(({ command }) => command.split(" ").slice(0, 2).join(" "));
  expect(commands).toEqual(
    expect.arrayContaining([
      "aigo bootstrap",
      "aigo-install install",
      "aigo-install ui",
      "aigo-install boot",
      "aigo-install agent-usage-manifest",
    ]),
  );
  for (const file of new Bun.Glob("**/*.{md,sh}").scanSync(skills)) {
    expect(readFileSync(join(skills, file), "utf8"), file).not.toMatch(
      /\baigo (?:install|ui|boot|agent-usage-manifest|skills show aigo-install)\b/,
    );
  }
});

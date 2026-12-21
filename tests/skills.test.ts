import { expect, test } from "bun:test";
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { description, version } from "../plugin.json";
import { cliExamples } from "../scripts/cli-examples";
import { readManifests } from "../scripts/sync-version";

const root = resolve(import.meta.dir, "..");
const skills = join(root, "skills");
const links = join(root, ".agents/skills");
const names = readdirSync(skills, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

function headingIds(file: string) {
  const ids = new Set<string>();
  Bun.markdown.render(readFileSync(file, "utf8"), {
    heading(text) {
      ids.add(
        text
          .toLowerCase()
          .replace(/[^\p{L}\p{N}_ -]/gu, "")
          .replaceAll(" ", "-"),
      );
      return text;
    },
  });
  return ids;
}

function localLinks(file: string) {
  const paths = new Set<string>();
  Bun.markdown.render(readFileSync(file, "utf8"), {
    link(text, { href }) {
      const [path, anchor] = href.split("#");
      if (!URL.canParse(href)) {
        const target = path ? resolve(dirname(file), decodeURIComponent(path)) : file;
        const label = `${file} → ${href}`;
        expect(existsSync(target), label).toBe(true);
        if (anchor && target.endsWith(".md")) {
          expect(headingIds(target), label).toContain(decodeURIComponent(anchor));
        }
        if (path) paths.add(target);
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
    expect(plugin.description, path).toBe(description);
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

test("CLI checks accept only one executable path", () => {
  const result = Bun.spawnSync([process.execPath, "scripts/check-cli.ts", "first", "second"], {
    cwd: root,
  });
  expect(result.exitCode).toBe(1);
  expect(result.stderr.toString()).toContain("bun scripts/check-cli.ts [aigo 路徑]");
});

test("getting started checks the current identity before offering sign-in", () => {
  const entry = join(skills, "aigo-getting-started/SKILL.md");
  const commands = cliExamples(entry).map(({ command }) => command);
  expect(commands.slice(0, 2)).toEqual(["aigo skills list --json", "aigo auth whoami"]);
  expect(commands).toContain("aigo login --passkey --email dev@example.com");
  expect(commands).toContain("aigo login --email dev@example.com");
  expect(readFileSync(entry, "utf8")).not.toContain("/api/v1/system/mode");
});

test("Windows onboarding verifies a native client and offers a side-by-side install", () => {
  const dir = join(skills, "aigo-getting-started");
  const entry = readFileSync(join(dir, "SKILL.md"), "utf8");
  const install = readFileSync(join(dir, "references/install-windows.md"), "utf8");
  const login = readFileSync(join(dir, "references/sign-in.md"), "utf8");
  expect(entry).toContain("Get-Command aigo -All");
  expect(entry).toContain("./references/install-windows.md");
  expect(entry).toContain("Remove-Item Env:AIGO_TOKEN,Env:AIGO_PASSWORD");
  expect(install).toContain("$origin/install.ps1");
  expect(install).toContain("$origin/cli/latest");
  expect(install).toContain("-InstallDir $dir -NoModifyPath");
  expect(login).not.toMatch(/Ctrl\+C.*Enter/);
  expect(install).toContain("Restricted");
  expect(install).toContain("aigo-v$version-windows-amd64.exe");
  expect(install).toContain("SHA256SUMS");
  expect(install).toContain("Get-FileHash");
  const examples = cliExamples(join(dir, "references/install-windows.md"));
  for (const command of [
    "aigo --version",
    "aigo skills list --json",
    "aigo auth whoami",
    "aigo update",
  ]) {
    expect(examples).toContainEqual({ command, checkFlags: true });
  }
  expect(install).not.toMatch(
    /Invoke-Expression|\biex\b|Set-ExecutionPolicy|-ExecutionPolicy\s|Unblock-File/i,
  );
  expect([entry, install, login].join("\n")).not.toMatch(/\bwsl\b/i);
});

test("passkey sign-in guides work without a password or browser launcher", () => {
  for (const path of [
    "aigo/SKILL.md",
    "aigo-cli/SKILL.md",
    "aigo-getting-started/references/sign-in.md",
  ]) {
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
    const powershell = entry.search(/\$env:AIGO_API_URL = ['"]https:\/\//);
    const firstCall = entry.search(/^\s*aigo (?:auth whoami|doctor --context|bootstrap|login)\b/m);
    expect(target, name).toBeGreaterThanOrEqual(0);
    expect(powershell, name).toBeGreaterThanOrEqual(0);
    expect(firstCall, name).toBeGreaterThan(Math.max(target, powershell));
    expect(entry, name).not.toMatch(/^\s*aigo --api-url /m);
  }
  for (const file of ["install-cli", "install-windows", "sign-in"]) {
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
  expect(manifest).toMatchObject({
    find_additional_modules: true,
    base_dir: ".",
    assets: { binding: "ASSETS", run_worker_first: true },
  });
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

const operationalGuides = {
  "aigo-cli": ["service-deployment", "worker-deployment", "ci-cd"],
  "aigo-console": [
    "accounts",
    "ai-gateway",
    "computers",
    "data-services",
    "dedicated",
    "diagnostics",
    "workers",
    "workloads",
  ],
  "aigo-worker-vs-service": ["automation", "workload-selection", "hybrid-blueprint"],
  "aigo-worker-guide": ["development", "workers-ai"],
  "aigo-custom-app-migration": [
    "assessment",
    "frontend-and-access",
    "data-and-jobs",
    "verification",
  ],
};

for (const [name, guides] of Object.entries(operationalGuides)) {
  test.each(guides)(`${name}/%s separates decisions, effects and verification`, (guide) => {
    const text = readFileSync(join(skills, name, "references", guide + ".md"), "utf8");
    expect(text.match(/^## .+$/gm)).toEqual([
      "## 適用條件",
      expect.stringMatching(/^## 選擇/),
      "## 設定與影響",
      "## 執行步驟",
      "## 成功判定",
      "## 失敗處理",
    ]);
  });
}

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

test("the embedded tenant guide works without Kubernetes access", () => {
  const client = readFileSync(join(skills, "aigo/SKILL.md"), "utf8");
  expect(client).not.toMatch(/kubectl|kubeconfig/);
});

import { expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";

const guide = join(import.meta.dir, "../skills/aigo-worker-guide");
const bindings = readFileSync(join(guide, "references/bindings-reference.md"), "utf8");
const workflow = bindings.split(/^## \d+\. Workflows /m)[1]?.split(/^## /m)[0] ?? "";
const manifest = workflow.split("```toml\n")[1]?.split("```")[0];
const entry = workflow.split("```ts\n")[1]?.split("```")[0];

test("Workflow binding and runtime import match the documented class", () => {
  const config = Bun.TOML.parse(manifest) as { workflows: { class_name: string }[] };
  expect(entry).toContain(
    "class " + config.workflows[0].class_name + " extends WorkflowEntrypoint",
  );
  const transpiler = new Bun.Transpiler({ loader: "ts" });
  expect(transpiler.scanImports(entry).map((item) => item.path)).toEqual(["cloudflare:workers"]);
});

test("Worker examples use the current namespace and runtime settings", () => {
  const skill = readFileSync(join(guide, "SKILL.md"), "utf8");
  const runtime = readFileSync(join(guide, "references/runtime-and-wrangler.md"), "utf8");
  const migration = readFileSync(join(guide, "../aigo-custom-app-migration/SKILL.md"), "utf8");
  const room = readFileSync(join(guide, "examples/durable-object-realtime/src/index.ts"), "utf8");
  for (const file of [skill, bindings, room]) expect(file).toContain(".aigo.fork(");
  for (const file of [skill, migration]) {
    expect(file).toContain("AIGO_AI_BASE_URL");
    expect(file).toContain("AIGO_AI_API_KEY");
  }
  for (const key of ["AIGO_CRONS", "AIGO_CACHE", "AIGO_BROWSER_CDP_URL", "AIGO_AI_MODELS"]) {
    expect(skill).toContain(key);
  }
  expect(bindings).toContain("AIGO_R2_SHOP_ASSETS_S3_ENDPOINT");
  expect(runtime).toContain("AIGO_SANDBOX_PROVIDER");
});

const cli = process.env.AIGO_V2_CLI;
const runtimeTest = test.skipIf(!cli);

async function dev(
  prepare: (dir: string) => void,
  check: (request: (path: string, body?: object) => Promise<Response>) => Promise<void>,
) {
  const dir = mkdtempSync(join(tmpdir(), "aigo-worker-"));
  try {
    prepare(dir);
    const child = spawn(resolve(cli!), ["dev", "--listen", "127.0.0.1:0", "--json"], {
      cwd: dir,
      env: { HOME: dir, PATH: process.env.PATH },
      stdio: ["ignore", "pipe", "inherit"],
      timeout: 15_000,
    });
    const exit = once(child, "close");
    const events = createInterface({ input: child.stdout });
    let trace = "";
    try {
      for await (const line of events) {
        const event = JSON.parse(line);
        if (event.type === "ready") {
          const url = new URL(event.url);
          expect(url.hostname).toBe("127.0.0.1");
          return await check((path, body) =>
            fetch(new URL(path, url), {
              method: body ? "POST" : "GET",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
              signal: AbortSignal.timeout(5000),
            }),
          );
        }
        trace += line + "\n";
      }
      throw new Error("Worker did not start\n" + trace);
    } finally {
      child.kill("SIGINT");
      await exit;
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

runtimeTest(
  "aigo dev loads the Workflow from the reference",
  async () => {
    await dev(
      (dir) => {
        writeFileSync(
          join(dir, "wrangler.toml"),
          'name = "orders"\nmain = "index.ts"\ncompatibility_date = "2026-01-01"\n' + manifest,
        );
        writeFileSync(
          join(dir, "index.ts"),
          entry + '\nexport default {fetch(){return new Response("loaded")}};\n',
        );
      },
      async (request) => {
        expect(await (await request("/")).text()).toBe("loaded");
      },
    );
  },
  20_000,
);

runtimeTest(
  "aigo dev forks the room with its stored events",
  async () => {
    await dev(
      (dir) => cpSync(join(guide, "examples/durable-object-realtime"), dir, { recursive: true }),
      async (request) => {
        expect((await request("/rooms/general/events", { body: "hello" })).status).toBe(201);
        expect((await request("/rooms/general/fork", { targetName: "copy" })).status).toBe(200);
        const copy = await request("/rooms/copy/events");
        expect(await copy.json()).toMatchObject({ room: "copy", items: [{ body: "hello" }] });
      },
    );
  },
  20_000,
);

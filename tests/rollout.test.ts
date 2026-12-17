import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const examples = join(import.meta.dir, "../skills/aigo-cli/examples");
const catalog = "catalog-template-rollout.sh";
const ci = "ci-worker-deploy.sh";
const api = "https://control.example.test";
const output = "sample-shop.yaml";
const manifest = "kind: ConfigMap\nmetadata:\n  name: sample\n";
const doctor = "aigo|doctor|--context|test-cluster|--output|text";
const exportCall =
  "aigo|templates|export|sample|--project|shop|--domain|app.example.test|--cluster-issuer|test-issuer";
const kubeArgs = "--server-side|--field-manager|aigo-catalog|--context|test-cluster|-f";

describe.skipIf(process.platform === "win32")("rollout examples", () => {
  let dir: string;
  const path = (name: string) => join(dir, name);
  const read = (name: string) => readFileSync(path(name), "utf8");

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "rollout-"));
    mkdirSync(path("bin"));
    for (const name of ["cat", "cmp", "head", "ln", "mktemp", "rm", "sed"]) {
      symlinkSync(Bun.which(name, { PATH: "/bin:/usr/bin" })!, path("bin/" + name));
    }
    const stub = `#!/bin/bash
set -eu
IFS='|'
echo "\${0##*/}|$*" >> calls
[[ "$AIGO_API_URL" == "${api}" ]] || exit 90
if [[ "$0" == */kubectl ]]; then
  cat < "\${!#}" > "$1.yaml"
  if [[ "$1" == diff ]]; then
    if [[ "$FAIL_STEP" == edit ]]; then echo changed > "${output}"; fi
    exit "$DIFF_STATUS"
  fi
elif [[ "$1" == templates ]]; then
  printf '%s' "$EXPORT_BODY"
fi
if [[ "$1" == "$FAIL_STEP" ]]; then exit 23; fi
`;
    for (const tool of ["aigo", "kubectl"]) {
      writeFileSync(path("bin/" + tool), stub, { mode: 0o700 });
    }
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function run(script: string, env: Record<string, string> = {}, args: string[] = [], input = "") {
    writeFileSync(path("calls"), "");
    const { exitCode, stdout, stderr } = Bun.spawnSync({
      cmd: ["/bin/bash", join(examples, script), ...args],
      cwd: dir,
      env: {
        PATH: path("bin"),
        HOME: dir,
        AIGO_API_URL: api,
        AIGO_PROJECT: "shop",
        AIGO_TOKEN: "fixture",
        KUBE_CONTEXT: "test-cluster",
        TEMPLATE_ID: "sample",
        APP_DOMAIN: "app.example.test",
        CLUSTER_ISSUER: "test-issuer",
        DIFF_STATUS: "1",
        EXPORT_BODY: manifest,
        FAIL_STEP: "",
        ...env,
      },
      stdin: Buffer.from(input),
      timeout: 5000,
    });
    return {
      exitCode,
      calls: read("calls").split("\n").filter(Boolean),
      stdout: stdout.toString(),
      stderr: stderr.toString(),
    };
  }

  for (const script of [ci, catalog]) {
    const required = script === ci ? "AIGO_TOKEN" : "KUBE_CONTEXT";
    test(`${script} checks the target before invoking tools`, () => {
      for (const key of ["AIGO_API_URL", "AIGO_PROJECT", required]) {
        const result = run(script, { [key]: "" });
        expect(result.exitCode).not.toBe(0);
        expect(result.stderr).toContain(key);
        expect(result.calls).toEqual([]);
      }
    });
  }

  test("catalog exports once, reviews and applies identical bytes to the selected target", () => {
    const result = run(catalog, {}, ["--set", "title=Demo site"], "yes\n");
    expect(result.exitCode).toBe(0);
    const file = result.calls[2].split("|").at(-1);
    expect(result.calls).toEqual([
      doctor,
      exportCall + "|--set|title=Demo site",
      `kubectl|diff|${kubeArgs}|${file}`,
      `kubectl|apply|${kubeArgs}|${file}`,
      "aigo|doctor|--context|test-cluster|--output|json",
    ]);
    for (const value of ["shop", "test-cluster", output]) expect(result.stdout).toContain(value);
    for (const name of [output, "diff.yaml", "apply.yaml"]) expect(read(name)).toBe(manifest);
    expect(statSync(path(output)).mode & 0o077).toBe(0);
    expect(readdirSync(dir).filter((name) => name.startsWith(output))).toEqual([output]);
  });

  test("catalog stops on a failed doctor or conflicting target", () => {
    expect(run(catalog, { FAIL_STEP: "doctor" })).toMatchObject({ exitCode: 23, calls: [doctor] });
    for (const args of [["--api-url", "other"], ["--api-url=other"]]) {
      expect(run(catalog, {}, args)).toMatchObject({ exitCode: 1, calls: [] });
    }
  });

  test("failed and empty exports leave nothing behind, so a retry exports afresh", () => {
    for (const env of [
      { FAIL_STEP: "templates", EXPORT_BODY: "partial" },
      { FAIL_STEP: "", EXPORT_BODY: "" },
    ]) {
      const result = run(catalog, env, [], "yes\n");
      expect(result.exitCode).not.toBe(0);
      expect(result.calls).toEqual([doctor, exportCall]);
      expect(readdirSync(dir).sort()).toEqual(["bin", "calls"]);
    }
    expect(run(catalog, {}, [], "yes\n").exitCode).toBe(0);
    expect(read(output)).toBe(manifest);
  });

  test("reuse requires an existing nonempty export, explicit opt-in and no export arguments", () => {
    const reuse = { REUSE_EXPORT: "true", OUT_FILE: "saved file.yaml" };
    const stopped = { exitCode: 1, calls: [] };
    expect(run(catalog, reuse)).toMatchObject(stopped);
    writeFileSync(path(reuse.OUT_FILE), "");
    expect(run(catalog, reuse)).toMatchObject(stopped);
    writeFileSync(path(reuse.OUT_FILE), "saved\n");
    expect(run(catalog, { OUT_FILE: reuse.OUT_FILE })).toMatchObject(stopped);
    const rejected = run(catalog, reuse, ["--set", "new=value"]);
    expect(rejected).toMatchObject(stopped);
    expect(rejected.stderr).toContain("export arguments");
    const result = run(catalog, reuse, [], "yes\n");
    expect(result.exitCode).toBe(0);
    expect(result.calls.some((call) => call.startsWith("aigo|templates|"))).toBe(false);
    for (const name of [reuse.OUT_FILE, "diff.yaml", "apply.yaml"])
      expect(read(name)).toBe("saved\n");
  });

  for (const status of [0, 2, 17]) {
    test(`catalog stops after diff status ${status} even with yes`, () => {
      const result = run(catalog, { DIFF_STATUS: String(status) }, [], "yes\n");
      expect(result.exitCode).toBe(status);
      expect(result.calls).toEqual([doctor, exportCall, expect.stringContaining("kubectl|diff|")]);
      expect(read(output)).toBe(manifest);
    });
  }

  for (const input of ["", "no\n", " yes \n", "YES\n"]) {
    test(`catalog refuses ${JSON.stringify(input)} after diff`, () => {
      const result = run(catalog, {}, [], input);
      expect(result.exitCode).toBe(1);
      expect(result.calls).toEqual([doctor, exportCall, expect.stringContaining("kubectl|diff|")]);
    });
  }

  test("catalog stops if the saved file changes after diff", () => {
    const result = run(catalog, { FAIL_STEP: "edit" }, [], "yes\n");
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("Export changed");
    expect(result.calls).toEqual([doctor, exportCall, expect.stringContaining("kubectl|diff|")]);
    expect(read("diff.yaml")).toBe(manifest);
  });

  const preflight = (file: string) => [
    "aigo|--version",
    "aigo|auth|whoami",
    `aigo|types|-c|${file}|--check`,
    `aigo|doctor|-c|${file}|--json`,
  ];
  for (const [index, step] of ["--version", "auth", "types", "doctor"].entries()) {
    test(`CI stops on failed ${step}`, () => {
      expect(run(ci, { FAIL_STEP: step })).toMatchObject({
        exitCode: 23,
        calls: preflight("wrangler.toml").slice(0, index + 1),
      });
    });
  }

  const logs = "aigo|logs|--project|shop|--service|sample-worker|--tail|50|--timestamps";
  test("approved CI job deploys with defaults and no prompt", () => {
    writeFileSync(path("wrangler.toml"), 'name = "sample-worker"\n');
    const result = run(ci);
    expect(result.exitCode).toBe(0);
    expect(result.calls).toEqual([
      ...preflight("wrangler.toml"),
      "aigo|deploy|--project|shop|-c|wrangler.toml",
      logs,
    ]);
  });

  for (const gated of ["false", "true"]) {
    test(`CI forwards manifest, route, secret references and access gated ${gated}`, () => {
      const file = "custom worker.toml";
      writeFileSync(path(file), 'name = "sample-worker"\n');
      const result = run(
        ci,
        {
          AIGO_ACCESS_GATED: gated,
          AIGO_ROUTE_HOST: "app.example.test",
          AIGO_SECRET_REFS: "ONE TWO",
        },
        [file],
      );
      const access = gated === "true" ? "|--access-gated" : "";
      expect(result.exitCode).toBe(0);
      expect(result.calls).toEqual([
        ...preflight(file),
        `aigo|deploy|--project|shop|-c|${file}|--route-host|app.example.test${access}|--secret|ONE|--secret|TWO`,
        logs,
      ]);
    });
  }
});

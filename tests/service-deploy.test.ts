import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cliExamples } from "../scripts/cli-examples";

const file = join(import.meta.dir, "../skills/aigo-cli/examples/ci-service-up-deploy.yml");
type Step = {
  run?: string;
  shell?: string;
  env?: Record<string, string>;
  with?: Record<string, unknown>;
};
const workflow = Bun.YAML.parse(readFileSync(file, "utf8")) as {
  jobs: { deploy: { steps: Step[]; environment: string; env: Record<string, string> } };
};
const job = workflow.jobs.deploy;
const [checkout, install, deploy] = job.steps;

test("the production secret is scoped to the Bash deployment step", () => {
  expect(job.environment).toBe("production");
  expect(job.env).not.toHaveProperty("AIGO_TOKEN");
  expect(checkout.with?.["persist-credentials"]).toBe(false);
  expect(install.shell).toBe("bash");
  expect(install.env?.AIGO_TOKEN).toBeUndefined();
  expect(deploy.shell).toBe("bash");
  expect(deploy.env?.AIGO_TOKEN).toBe("${{ secrets.AIGO_TOKEN }}");
});

test("CLI checks include the workflow upload and conditional query without jq flags", () => {
  const commands = cliExamples(file).filter(({ checkFlags }) => checkFlags);
  expect(commands.map(({ command }) => command.replace(/\s+/g, " "))).toEqual([
    "aigo skills list --json",
    "aigo auth whoami",
    'aigo up --project "$AIGO_PROJECT" --service "$AIGO_SERVICE" --dockerfile Dockerfile --port 8080 .',
    'aigo git builds --project "$AIGO_PROJECT" --service "$AIGO_SERVICE" --output json',
  ]);
});

const upload = "up --project shop --service api --dockerfile Dockerfile --port 8080 .";
const query = "git builds --project shop --service api --output json";
const receipt = {
  build_runs: [
    { service_name: "other", build_id: "b1" },
    { service_name: "api", build_id: "b2" },
  ],
};
const previous = { build_id: "b1", status: "succeeded", auto_deployed: true };
function result(status: string, auto_deployed: unknown = false, error_summary = "") {
  return { items: [previous, { build_id: "b2", status, auto_deployed, error_summary }] };
}
const success = result("succeeded", true);
const missing = { items: [previous] };

describe.skipIf(process.platform === "win32")("Service workflow Bash", () => {
  let dir: string;
  const path = (name: string) => join(dir, name);
  const write = (name: string, contents: string) =>
    writeFileSync(path(name), contents, { mode: 0o700 });

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "aigo-service-ci-"));
    symlinkSync(Bun.which("jq")!, path("jq"));
    write("calls", "");
    write("count", "0\n");
    write("sleep", '#!/bin/bash\necho "sleep $*" >> calls\n');
    write(
      "aigo",
      `#!/bin/bash
set -eu
echo "$*" >> calls
case "$1" in
  skills) echo '[{"name":"aigo"}]' ;;
  auth) exit "$AUTH_EXIT" ;;
  up) echo "$RECEIPT"; exit "$UP_EXIT" ;;
  git)
    read -r index < count
    echo "$((index + 1))" > count
    if (( index >= REPLY_COUNT )); then index=$((REPLY_COUNT - 1)); fi
    {
      read -r rc
      IFS= read -r response
    } < "reply-$index"
    if (( rc == 1 )); then echo "HTTP 403" >&2; fi
    echo "$response"
    exit "$rc" ;;
  *) exit 99 ;;
esac
`,
    );
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function run(replies: (object | number | string)[], env: Record<string, string> = {}) {
    replies.forEach((reply, i) => {
      const rc = typeof reply === "number" ? reply : 0;
      const body = typeof reply === "string" ? reply : JSON.stringify(reply);
      write("reply-" + i, rc + "\n" + body + "\n");
    });
    const process = Bun.spawnSync({
      cmd: ["/bin/bash", "--noprofile", "--norc", "-eo", "pipefail", "-c", deploy.run!],
      cwd: dir,
      env: {
        PATH: dir,
        HOME: dir,
        RUNNER_TEMP: dir,
        AIGO_API_URL: "https://team.example.test",
        AIGO_PROJECT: "shop",
        AIGO_SERVICE: "api",
        AIGO_TOKEN: "fixture-token",
        AUTH_EXIT: "0",
        UP_EXIT: "0",
        RECEIPT: JSON.stringify(receipt),
        REPLY_COUNT: String(replies.length),
        ...env,
      },
      timeout: 12000,
    });
    const calls = readFileSync(path("calls"), "utf8").split("\n").filter(Boolean);
    const output = process.stdout.toString() + process.stderr.toString();
    expect(output).not.toContain("fixture-token");
    expect(calls.filter((call) => call.startsWith("up ")).length).toBeLessThanOrEqual(1);
    return { exit: process.exitCode, calls, output };
  }

  for (const key of ["AIGO_API_URL", "AIGO_PROJECT", "AIGO_SERVICE", "AIGO_TOKEN"]) {
    test(`stops before CLI calls without ${key}`, () => {
      const runResult = run([success], { [key]: "" });
      expect(runResult.exit).not.toBe(0);
      expect(runResult.output).toContain(key);
      expect(runResult.calls).toEqual([]);
    });
  }

  test("stops on a failed identity check", () => {
    expect(run([success], { AUTH_EXIT: "1" })).toMatchObject({
      exit: 1,
      calls: ["skills list --json", "auth whoami"],
    });
  });

  test("never retries a failed upload or uses its partial response", () => {
    expect(run([success], { UP_EXIT: "1" })).toMatchObject({
      exit: 1,
      calls: ["skills list --json", "auth whoami", upload],
    });
  });

  for (const build_runs of [
    [],
    [receipt.build_runs[0]],
    [receipt.build_runs[1], receipt.build_runs[1]],
  ]) {
    test(`rejects ${build_runs.length} unrelated or ambiguous build IDs`, () => {
      const attempt = run([success], { RECEIPT: JSON.stringify({ build_runs }) });
      expect(attempt.exit).not.toBe(0);
      expect(attempt.output).toContain("Expected one build ID");
      expect(attempt.calls.at(-1)).toBe(upload);
    });
  }

  test("waits for this service's exact ID through missing, queued and running", () => {
    const attempt = run([missing, result("queued"), result("running"), success]);
    expect(attempt.exit).toBe(0);
    expect(attempt.output).toContain("Build b2 succeeded and was deployed");
    expect(attempt.calls).toEqual([
      "skills list --json",
      "auth whoami",
      upload,
      query,
      "sleep 10",
      query,
      "sleep 10",
      query,
      "sleep 10",
      query,
    ]);
  });

  test("403 stops on the first query, before sleeping or trying a later success", () => {
    const attempt = run([1, success]);
    expect(attempt.exit).toBe(1);
    expect(attempt.output).toContain("HTTP 403");
    expect(attempt.output).toContain("Build query failed");
    expect(attempt.calls).toEqual(["skills list --json", "auth whoami", upload, query]);
  });

  test("only a transient query error is retried", () => {
    const attempt = run([75, success]);
    expect(attempt.exit).toBe(0);
    expect(attempt.output).toContain("temporary query failure");
    expect(attempt.calls.slice(-3)).toEqual([query, "sleep 10", query]);
  });

  for (const [status, deployment] of [
    ["failed", false],
    ["succeeded", false],
    ["succeeded", "true"],
    ["succeeded", null],
  ] as const) {
    test(`${status} with auto_deployed=${JSON.stringify(deployment)} fails with a reason`, () => {
      const attempt = run([result(status, deployment, "fixture reason"), success]);
      expect(attempt.exit).toBe(1);
      expect(attempt.output).toContain("fixture reason");
      expect(attempt.calls.slice(3)).toEqual([query]);
    });
  }

  for (const reply of ["not JSON", {}, result("unknown")]) {
    test(`rejects an invalid response: ${JSON.stringify(reply)}`, () => {
      const attempt = run([reply, success]);
      expect(attempt.exit).not.toBe(0);
      expect(attempt.calls.slice(3)).toEqual([query]);
    });
  }

  for (const [reply, last] of [
    [missing, "not listed"],
    [result("running"), "running"],
    [75, "temporary query failure"],
  ] as const) {
    test(`times out with the last result: ${last}`, () => {
      const attempt = run([reply]);
      expect(attempt.exit).toBe(1);
      expect(attempt.output).toContain("Timed out tracking build b2");
      expect(attempt.output).toContain("Last result: " + last);
      expect(attempt.calls.filter((call) => call === query)).toHaveLength(90);
      expect(attempt.calls.filter((call) => call === "sleep 10")).toHaveLength(89);
    }, 15000);
  }
});

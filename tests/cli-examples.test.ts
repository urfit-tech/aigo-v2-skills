import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkCommand } from "../scripts/check-cli";
import { cliExamples } from "../scripts/cli-examples";

function examples(markdown: string) {
  const dir = mkdtempSync(join(tmpdir(), "aigo-examples-"));
  try {
    const file = join(dir, "examples.md");
    writeFileSync(file, markdown);
    return cliExamples(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("PowerShell examples include native commands and inline invocations", () => {
  const source = [
    "```powershell",
    "  & $cli skills list `",
    "    --json # check the result",
    "aigo.exe login --email 'dev@example.com'",
    "& $installer -InstallDir $dir",
    "# & $cli ignore",
    "Write-Output '& $cli ignored'",
    "& $cliOther --ignore",
    "```",
    "```pwsh",
    "aigo --version",
    "& $cli auth whoami | ConvertFrom-Json -AsHashtable",
    "```",
    "Use `& $cli update` to update the client.",
    "```text",
    "& $cli ignore",
    "```",
  ];
  expect(examples(source.join("\r\n"))).toEqual(
    [
      "aigo skills list --json",
      "aigo login --email 'dev@example.com'",
      "aigo --version",
      "aigo auth whoami",
      "aigo update",
    ].map((command) => ({ command, checkFlags: true })),
  );
});

test("PowerShell flags are checked using only static help paths", () => {
  const requests: string[][] = [];
  const help = (path: string[]) => {
    requests.push([...path]);
    return path.length === 2 ? "Options:\n  --json" : "Usage:\nCommands:\n";
  };
  const [valid, invalid] = examples(
    [
      "```pwsh",
      "& $cli skills list --json",
      "& $cli skills list --bogus $(throw 'docs are not code')",
      "```",
    ].join("\n"),
  );
  checkCommand(valid, help);
  expect(() => checkCommand(invalid, help)).toThrow("aigo skills list 查無 --bogus");
  const paths = [[], ["skills"], ["skills", "list"]];
  expect(requests).toEqual([...paths, ...paths]);
});

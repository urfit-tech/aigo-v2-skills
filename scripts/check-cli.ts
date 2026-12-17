import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { cliExamples } from "./cli-examples";

const root = resolve(import.meta.dir, "..");
const binary = Bun.argv[2] ?? "aigo";
const cli = Bun.which(binary);
if (!cli) {
  console.error(`找不到 ${binary}，請指定 AI-GO v2 的執行檔路徑。`);
  process.exit(1);
}

const run = (...args: string[]) => {
  const result = Bun.spawnSync([cli, ...args], {
    env: { PATH: process.env.PATH },
    timeout: 5000,
  });
  if (!result.success) throw new Error(`aigo ${args.join(" ")} 執行失敗`);
  return result.stdout.toString();
};

const helpCache = new Map<string, string>();

function help(path: string[]) {
  const key = path.join(" ");
  let text = helpCache.get(key);
  if (!text) {
    text = run("help", ...path);
    helpCache.set(key, text);
  }
  return text;
}

function checkCommand(command: string, checkFlags: boolean) {
  const args = command.replace(/^aigo\s+(?:--api-url\s+\S+\s+)?/, "");
  const path: string[] = [];
  let usage = help(path);
  for (const word of args.split(/\s+/)) {
    if (!usage.includes("\nCommands:\n") || !/^[a-z][a-z0-9-]*$/.test(word)) break;
    path.push(word);
    usage = help(path);
  }
  if (!checkFlags) return;
  const flagPattern = /(?<!\S)--?[a-zA-Z][\w-]*/g;
  const flags = new Set(usage.match(flagPattern));
  for (const flag of command.match(flagPattern) ?? []) {
    if (!flags.has(flag)) throw new Error(`aigo ${path.join(" ")} 查無 ${flag}`);
  }
}

function checkSkills() {
  const embeddedNames = ["aigo", "aigo-install"];
  try {
    const skills = JSON.parse(run("skills", "list", "--json"));
    for (const name of embeddedNames) {
      if (!skills.some((skill: { name: string }) => skill.name === name)) throw new Error(name);
    }
  } catch {
    throw new Error(
      "無法列出 aigo 和 aigo-install。請檢查 PATH，或用 bun scripts/check-cli.ts <v2 執行檔路徑> 重試。",
    );
  }
  for (const name of embeddedNames) {
    const local = readFileSync(join(root, "skills", name, "SKILL.md"), "utf8");
    const embedded = run("skills", "show", name);
    if (local !== embedded) {
      throw new Error(`${name} 與 CLI 內嵌文件不同，請確認 CLI 建置版本或在 aigo-rs 同步技能。`);
    }
  }
}

function checkDocs() {
  let count = 0;
  for (const file of new Bun.Glob("skills/**/*.{md,sh}").scanSync(root)) {
    for (const { command, checkFlags } of cliExamples(join(root, file))) {
      try {
        checkCommand(command, checkFlags);
        count++;
      } catch (error) {
        throw new Error(`${file} ${command}\n${error}`);
      }
    }
  }
  console.log(`已核對 ${count} 處 CLI 用法與兩份內嵌技能。`);
}

try {
  checkSkills();
  checkDocs();
} catch (error) {
  console.error(`${cli}\n${error}`);
  process.exit(1);
}

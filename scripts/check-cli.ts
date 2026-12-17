import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { cliExamples } from "./cli-examples";

const root = resolve(import.meta.dir, "..");

function checkCli(name: string, binary: string) {
  const cli = Bun.which(binary);
  if (!cli) {
    throw new Error(`找不到 ${binary}，請指定 AI-GO v2 的執行檔路徑。`);
  }

  const run = (...args: string[]) => {
    const result = Bun.spawnSync([cli, ...args], {
      env: { PATH: process.env.PATH },
      timeout: 5000,
    });
    if (!result.success) throw new Error(`${name} ${args.join(" ")} 執行失敗`);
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
    const args = command.slice(name.length).replace(/^\s+(?:--api-url\s+\S+\s+)?/, "");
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
      if (!flags.has(flag)) throw new Error(`${name} ${path.join(" ")} 查無 ${flag}`);
    }
  }

  const skills = JSON.parse(run("skills", "list", "--json"));
  if (!Array.isArray(skills) || skills.length !== 1 || skills[0]?.name !== name) {
    throw new Error(`${binary} 應只列出 ${name} 技能。`);
  }
  const local = readFileSync(join(root, "skills", name, "SKILL.md"), "utf8");
  if (local !== run("skills", "show", name)) {
    throw new Error(`${binary} 內嵌文件與 skills/${name}/SKILL.md 不同。`);
  }

  let count = 0;
  for (const file of new Bun.Glob("skills/**/*.{md,sh}").scanSync(root)) {
    for (const { command, checkFlags } of cliExamples(join(root, file))) {
      if (!command.startsWith(name + " ")) continue;
      try {
        checkCommand(command, checkFlags);
        count++;
      } catch (error) {
        throw new Error(`${file} ${command}\n${error}`);
      }
    }
  }
  console.log(`已核對 ${name} 的 ${count} 處 CLI 用法與內嵌技能。`);
}

try {
  checkCli("aigo", Bun.argv[2] ?? "aigo");
  if (Bun.argv[3]) checkCli("aigo-install", Bun.argv[3]);
} catch (error) {
  console.error(String(error));
  process.exit(1);
}

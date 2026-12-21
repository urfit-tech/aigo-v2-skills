import { readFileSync } from "node:fs";

export type Example = { command: string; checkFlags: boolean };

type Workflow = {
  jobs?: Record<string, { steps?: { run?: string; shell?: string }[] }>;
};

function expandArgumentArrays(shell: string) {
  const arrays = new Map<string, string>();
  for (const [, name, operator, items] of shell.matchAll(/^[ \t]*(\w+)(\+?=)\(([^)]*)\)/gm)) {
    const previous = operator === "+=" ? (arrays.get(name) ?? "") : "";
    arrays.set(name, (previous + " " + items).trim().replace(/\s+/g, " "));
  }
  return shell.replace(/"\$\{(\w+)\[@\]\}"/g, (raw, name) => arrays.get(name) ?? raw);
}

function powerShellCommand(line: string) {
  const invocation = line.trim().match(/^(?:&\s*\$cli|aigo(?:\.exe)?)\s+(.+)$/i);
  if (!invocation) return;
  const args: string[] = [];
  for (const [word] of invocation[1].matchAll(/'(?:''|[^'])*'|"(?:`.|[^"`])*"|[^\s;|]+|[;|]/g)) {
    if (word.startsWith("#") || word === ";" || word === "|") break;
    args.push(word);
  }
  if (args.length) return "aigo " + args.join(" ");
}

export function cliExamples(file: string) {
  const source = readFileSync(file, "utf8");
  const examples: Example[] = [];

  function shell(code: string) {
    const text = expandArgumentArrays(code.replace(/\\\r?\n/g, " "));
    for (const line of text.split("\n")) {
      const command = line
        .trim()
        .replace(/^if\s+(?=aigo )/, "")
        .split(/\s+(?:#|\||\d?>)|;\s*then\b/)[0];
      if (command.startsWith("aigo ")) examples.push({ command, checkFlags: true });
    }
    return code;
  }

  function powerShell(code: string) {
    for (const line of code.replace(/`\r?\n/g, " ").split("\n")) {
      const command = powerShellCommand(line);
      if (command) examples.push({ command, checkFlags: true });
    }
    return code;
  }

  if (file.endsWith(".sh")) {
    shell(source);
  } else if (file.endsWith(".ps1")) {
    powerShell(source);
  } else if (/\.ya?ml$/.test(file)) {
    const workflow = Bun.YAML.parse(source) as Workflow | null;
    for (const job of Object.values(workflow?.jobs ?? {})) {
      for (const step of job.steps ?? []) {
        if (typeof step.run !== "string") continue;
        if (step.shell === "pwsh" || step.shell === "powershell") powerShell(step.run);
        else if (!step.shell || step.shell === "bash" || step.shell === "sh") shell(step.run);
      }
    }
  } else {
    Bun.markdown.render(source, {
      code: (code, meta) => {
        const language = meta?.language?.toLowerCase();
        if (language === "sh" || language === "bash") return shell(code);
        if (language === "powershell" || language === "pwsh") return powerShell(code);
        return code;
      },
      codespan: (command) => {
        if (command.startsWith("aigo ")) {
          examples.push({ command, checkFlags: false });
        } else {
          const invocation = powerShellCommand(command);
          if (invocation) examples.push({ command: invocation, checkFlags: true });
        }
        return command;
      },
    });
  }
  return examples;
}

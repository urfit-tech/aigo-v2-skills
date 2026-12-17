import { readFileSync } from "node:fs";

type Example = { command: string; checkFlags: boolean };

function expandArgumentArrays(shell: string) {
  const arrays = new Map<string, string>();
  for (const [, name, operator, items] of shell.matchAll(/^[ \t]*(\w+)(\+?=)\(([^)]*)\)/gm)) {
    const previous = operator === "+=" ? (arrays.get(name) ?? "") : "";
    arrays.set(name, (previous + " " + items).trim().replace(/\s+/g, " "));
  }
  return shell.replace(/"\$\{(\w+)\[@\]\}"/g, (raw, name) => arrays.get(name) ?? raw);
}

export function cliExamples(file: string) {
  const source = readFileSync(file, "utf8");
  const examples: Example[] = [];

  function shell(code: string) {
    const text = expandArgumentArrays(code.replace(/\\\r?\n/g, " "));
    for (const line of text.split("\n")) {
      const command = line.split(/\s+#/)[0].trim();
      if (/^aigo(?:-install)? /.test(command)) examples.push({ command, checkFlags: true });
    }
    return code;
  }

  if (file.endsWith(".sh")) {
    shell(source);
  } else {
    Bun.markdown.render(source, {
      code: (code, meta) =>
        meta?.language === "sh" || meta?.language === "bash" ? shell(code) : code,
      codespan: (command) => {
        if (/^aigo(?:-install)? /.test(command)) examples.push({ command, checkFlags: false });
        return command;
      },
    });
  }
  return examples;
}

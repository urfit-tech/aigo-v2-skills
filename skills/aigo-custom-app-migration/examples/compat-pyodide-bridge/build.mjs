import { copyFile, mkdir } from "node:fs/promises";

await mkdir("python/pyodide", { recursive: true });
for (const file of [
  "pyodide.mjs",
  "pyodide.asm.mjs",
  "pyodide.asm.wasm",
  "python_stdlib.zip",
  "pyodide-lock.json",
]) {
  await copyFile(`node_modules/pyodide/${file}`, `python/pyodide/${file}`);
}

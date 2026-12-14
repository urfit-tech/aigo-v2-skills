import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parentPort, workerData } from "node:worker_threads";

const IDLE = 0;
const { sab, pyodideDir, wheelPaths, actionsDir, bootstrapPath } = workerData;
const control = new Int32Array(sab, 0, 4);
const chunkView = new Uint8Array(sab, 16);

function callHost(name, payload) {
  Atomics.store(control, 0, IDLE);
  parentPort.postMessage({ type: "call", name, payload });
  const chunks = [];
  for (;;) {
    Atomics.wait(control, 0, IDLE);
    chunks.push(Buffer.from(chunkView.subarray(0, control[1])));
    if (control[2] === 1) break;
    Atomics.store(control, 0, IDLE);
    Atomics.notify(control, 0);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function loadActionSources(dir) {
  const sources = {};
  for (const entry of await readdir(dir, { recursive: true })) {
    if (!entry.endsWith(".py")) continue;
    const actionName = entry.split(path.sep).join("/").slice(0, -3);
    sources[actionName] = await readFile(path.join(dir, entry), "utf8");
  }
  return sources;
}

const { loadPyodide } = await import(pathToFileURL(path.join(pyodideDir, "pyodide.mjs")).href);

// Worker threads lack a numeric stdout/stderr fd in Pyodide's default Node writer.
const pyodide = await loadPyodide({
  indexURL: `${pyodideDir}${path.sep}`,
  stdout: (line) => console.log(line),
  stderr: (line) => console.error(line),
});

if (wheelPaths.length > 0) {
  await pyodide.loadPackage(wheelPaths, { messageCallback: () => {} });
}

pyodide.registerJsModule("aigo_host", { call: callHost });
const bootstrapSource = await readFile(bootstrapPath, "utf8");
const runtime = pyodide.runPython(
  [
    "import sys, types",
    "mod = types.ModuleType('aigo_runtime')",
    "exec(compile(source, 'python-bootstrap.py', 'exec'), mod.__dict__)",
    "sys.modules['aigo_runtime'] = mod",
    "mod",
  ].join("\n"),
  { globals: pyodide.toPy({ source: bootstrapSource }) },
);

runtime.register_actions(JSON.stringify(await loadActionSources(actionsDir)));

parentPort.on("message", (message) => {
  const envelope = runtime.run_action(JSON.stringify(message.job));
  parentPort.postMessage({ type: "done", envelope });
});

parentPort.postMessage({ type: "ready" });

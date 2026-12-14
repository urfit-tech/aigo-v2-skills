import { Worker } from "node:worker_threads";

const IDLE = 0;
const READY = 1;
const CHUNK_BYTES = 1 << 20;

export function createPythonEngine({
  workerScriptPath,
  bootstrapPath,
  pyodideDir,
  wheelPaths = [],
  actionsDir,
}) {
  let thread = null;
  let queue = Promise.resolve();

  function stop(target) {
    target.alive = false;
    if (thread === target) thread = null;
    target.worker.terminate();
  }

  async function writeReply(target, text) {
    const bytes = Buffer.from(text, "utf8");
    let offset = 0;
    do {
      while (target.alive && Atomics.load(target.control, 0) === READY) {
        await Atomics.waitAsync(target.control, 0, READY, 1000).value;
      }
      if (!target.alive) return;
      const length = Math.min(CHUNK_BYTES, bytes.length - offset);
      target.chunk.set(bytes.subarray(offset, offset + length));
      offset += length;
      target.control[1] = length;
      target.control[2] = offset >= bytes.length ? 1 : 0;
      Atomics.store(target.control, 0, READY);
      Atomics.notify(target.control, 0);
    } while (offset < bytes.length);
  }

  function spawn() {
    const sab = new SharedArrayBuffer(16 + CHUNK_BYTES);
    const worker = new Worker(workerScriptPath, {
      env: {},
      workerData: { sab, pyodideDir, wheelPaths, actionsDir, bootstrapPath },
    });
    worker.unref();
    const target = {
      worker,
      alive: true,
      control: new Int32Array(sab, 0, 4),
      chunk: new Uint8Array(sab, 16),
      activeCall: null,
    };
    target.ready = new Promise((resolve, reject) => {
      target.onReady = resolve;
      target.onFailure = reject;
    });
    worker.on("message", (msg) => {
      if (msg.type === "ready") {
        target.onReady();
      } else if (msg.type === "call") {
        target.activeCall.handleHostCall(msg.name, msg.payload).then(
          (replyText) => writeReply(target, replyText),
          (error) => {
            target.activeCall?.settle({ crash: error });
            stop(target);
          },
        );
      } else if (msg.type === "done") {
        target.activeCall?.settle({ envelope: JSON.parse(msg.envelope) });
      }
    });
    const onFail = (error) => {
      target.alive = false;
      if (thread === target) thread = null;
      target.onFailure(error);
      target.activeCall?.settle({ crash: error });
    };
    worker.on("error", onFail);
    worker.on("exit", (code) => onFail(new Error(`Pyodide worker exited (${code})`)));
    return target;
  }

  async function executeSerial(job, handleHostCall) {
    thread ??= spawn();
    const target = thread;
    target.worker.ref();
    await target.ready;
    const outcome = await new Promise((settle) => {
      const timer = setTimeout(() => {
        settle({ timeout: true });
        stop(target);
      }, job.timeoutMs ?? 30_000);
      target.activeCall = {
        handleHostCall,
        settle: (value) => {
          clearTimeout(timer);
          settle(value);
        },
      };
      target.worker.postMessage({ job });
    });
    target.activeCall = null;
    target.worker.unref();
    if (outcome.crash) throw outcome.crash;
    return outcome;
  }

  return {
    run(job, handleHostCall) {
      const next = queue.then(() => executeSerial(job, handleHostCall));
      queue = next.catch(() => {});
      return next;
    },
  };
}

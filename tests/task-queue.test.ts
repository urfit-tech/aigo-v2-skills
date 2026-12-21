import { Database } from "bun:sqlite";
import { expect, mock, onTestFinished, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import worker from "../skills/aigo-worker-guide/examples/fullstack-d1-queues/src";

const example = join(import.meta.dir, "../skills/aigo-worker-guide/examples/fullstack-d1-queues");

type Task = { id: string; title: string; notes: string };
type StoredTask = Task & { summary: string | null; created_at: string };

function migrate(db: Database, name: string) {
  db.exec(readFileSync(join(example, "migrations", name), "utf8"));
}

function fixture() {
  const db = new Database(":memory:");
  onTestFinished(() => db.close());
  migrate(db, "0001_init.sql");
  migrate(db, "0002_summary_outbox.sql");
  const send = mock(async (_job: { taskId: string }) => {});
  const run = mock(async () => ({ choices: [{ message: { content: " Summary " } }] }));
  const env = {
    API_LIMITER: { limit: async () => ({ success: true }) },
    DB: {
      prepare(sql: string) {
        const statement = db.query(sql);
        function bind(...values: (string | null)[]) {
          return {
            first: () => statement.get(...values),
            all: () => ({ results: statement.all(...values) }),
            run: () => statement.run(...values),
          };
        }
        return { bind, ...bind() };
      },
    },
    SUMMARY_QUEUE: { send },
    AI: { run },
  } as unknown as Parameters<typeof worker.fetch>[1];

  const url = "https://example.test/api/tasks";
  const post = (key?: string, caller?: string, title = " Task ", notes = " Notes ") => {
    const headers = new Headers();
    if (key !== undefined) headers.set("Idempotency-Key", key);
    if (caller !== undefined) headers.set("x-aigo-user-id", caller);
    return worker.fetch(
      new Request(url, { method: "POST", headers, body: JSON.stringify({ title, notes }) }),
      env,
    );
  };
  const list = async () =>
    (await worker.fetch(new Request(url), env)).json<{ items: StoredTask[] }>();
  const tick = () => worker.scheduled({} as Parameters<typeof worker.scheduled>[0], env);
  async function deliver(taskId: string) {
    const ack = mock(() => {});
    const retry = mock(() => {});
    await worker.queue(
      { messages: [{ body: { taskId }, ack, retry }] } as unknown as Parameters<
        typeof worker.queue
      >[0],
      env,
    );
    return { ack, retry };
  }
  return { db, post, list, tick, deliver, send, run };
}

test("unkeyed creates stay independent and a failed send is retried once the queue recovers", async () => {
  const { post, list, send, tick } = fixture();
  send.mockRejectedValueOnce(new Error("queue unavailable"));
  const response = await post();
  expect(response.status).toBe(201);
  const task = await response.json<Task>();
  expect(task).toEqual({ id: expect.any(String), title: "Task", notes: "Notes" });
  expect((await list()).items).toEqual([
    { ...task, summary: null, created_at: expect.any(String) },
  ]);
  const second = await (await post()).json<Task>();
  expect(second.id).not.toBe(task.id);
  await tick();
  await tick();
  expect(send.mock.calls).toEqual([
    [{ taskId: task.id }],
    [{ taskId: second.id }],
    [{ taskId: task.id }],
  ]);
});

test("keys replay trimmed payloads per caller without duplicate rows or sends", async () => {
  const { post, send, list, tick } = fixture();
  send.mockRejectedValueOnce(new Error("queue unavailable"));
  const first = await (await post("key", "alice")).json<Task>();
  const replay = await post("key", "alice", "Task", "Notes");
  expect(replay.status).toBe(201);
  expect(await replay.json()).toEqual(first);
  expect((await post("key", "alice", "Other")).status).toBe(409);
  expect((await post("key", "alice", "Task", "Other")).status).toBe(409);
  expect((await post(" ")).status).toBe(400);
  expect((await post("x".repeat(129))).status).toBe(400);
  const other = await (await post("key", "bob")).json<Task>();
  expect(other.id).not.toBe(first.id);
  expect(send).toHaveBeenCalledTimes(2);
  expect((await list()).items).toHaveLength(2);
  await tick();
  expect(send).toHaveBeenCalledTimes(3);
  expect(send).toHaveBeenLastCalledWith({ taskId: first.id });
});

test("scheduled retries are bounded and skip legacy tasks", async () => {
  const manifest = Bun.TOML.parse(readFileSync(join(example, "wrangler.toml"), "utf8"));
  expect(manifest).toMatchObject({ triggers: { crons: ["*/5 * * * *"] } });
  using db = new Database(":memory:");
  migrate(db, "0001_init.sql");
  db.exec("INSERT INTO tasks (id, title) VALUES ('old', 'Existing')");
  migrate(db, "0002_summary_outbox.sql");
  expect(db.query("SELECT title, summary_pending FROM tasks").get()).toEqual({
    title: "Existing",
    summary_pending: 0,
  });
  const f = fixture();
  for (let i = 0; i < 11; i++) {
    f.db
      .query("INSERT INTO tasks (id, title, summary_pending) VALUES (?, 'Pending', 1)")
      .run(String(i));
  }
  await f.tick();
  expect(f.send).toHaveBeenCalledTimes(10);
  await f.tick();
  expect(f.send).toHaveBeenCalledTimes(11);
});

test("the example requests the documented default model only when the queue runs", async () => {
  const manifest = Bun.TOML.parse(readFileSync(join(example, "wrangler.toml"), "utf8"));
  expect(manifest).toMatchObject({
    ai: { binding: "AI" },
    queues: { consumers: [{ max_retries: 3, dead_letter_queue: "task-summaries-dlq" }] },
  });
  const { post, run, deliver, list } = fixture();
  const response = await post();
  expect(response.status).toBe(201);
  expect(run).not.toHaveBeenCalled();
  expect((await list()).items[0].summary).toBeNull();
  const { id } = await response.json<Task>();
  run.mockResolvedValueOnce({ choices: [] });
  await deliver(id);
  expect(run).toHaveBeenCalledWith("default", expect.anything(), { shape: "openai" });
  expect((await list()).items[0].summary).toBe("Task");
});

test("consumer retries AI failures, then acknowledges completed and missing tasks without more AI calls", async () => {
  const { post, run, list, deliver } = fixture();
  const { id } = await (await post()).json<Task>();
  run.mockRejectedValueOnce(new Error("AI unavailable"));
  const failed = await deliver(id);
  expect(failed.retry).toHaveBeenCalledWith({ delaySeconds: 30 });
  expect(failed.ack).not.toHaveBeenCalled();
  expect((await deliver(id)).ack).toHaveBeenCalledTimes(1);
  expect((await deliver(id)).ack).toHaveBeenCalledTimes(1);
  expect((await deliver("missing")).ack).toHaveBeenCalledTimes(1);
  expect(run).toHaveBeenCalledTimes(2);
  expect((await list()).items[0].summary).toBe("Summary");
});

test("a second delivery finishing later cannot overwrite a stored summary", async () => {
  const { post, run, db, deliver } = fixture();
  const { id } = await (await post()).json<Task>();
  run.mockImplementationOnce(async () => {
    db.query("UPDATE tasks SET summary = 'First' WHERE id = ?").run(id);
    return { choices: [{ message: { content: "Late" } }] };
  });
  expect((await deliver(id)).ack).toHaveBeenCalledTimes(1);
  expect(db.query("SELECT summary FROM tasks").get()).toEqual({ summary: "First" });
});

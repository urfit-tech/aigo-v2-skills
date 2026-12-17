interface SummaryJob {
  taskId: string;
}

interface OpenAiChatResponse {
  choices?: Array<{
    message?: { content?: string | null };
  }>;
}

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  SUMMARY_QUEUE: Queue<SummaryJob>;
  AI: {
    run(
      model: string,
      inputs: Record<string, unknown>,
      options?: { shape?: "openai" | "workers_ai" | "legacy" },
    ): Promise<OpenAiChatResponse>;
  };
  API_LIMITER: {
    limit(options: { key: string }): Promise<{ success: boolean }>;
  };
}

function bindingErrorResponse(error: unknown): Response {
  const err = error as { status?: number; problem?: { code?: string; type?: string } };
  const status = typeof err?.status === "number" && err.status >= 400 ? err.status : 500;
  return Response.json(
    {
      error: err?.problem?.code ?? "binding_error",
      type: err?.problem?.type ?? null,
    },
    { status },
  );
}

async function enqueueSummary(env: Env, taskId: string) {
  try {
    await env.SUMMARY_QUEUE.send({ taskId });
    await env.DB.prepare("UPDATE tasks SET summary_pending = 0 WHERE id = ?").bind(taskId).run();
  } catch {
    console.warn("Summary dispatch pending scheduled retry", taskId);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }

    const caller = request.headers.get("x-aigo-user-id");
    const { success } = await env.API_LIMITER.limit({ key: caller ?? "anonymous" });
    if (!success) {
      return Response.json({ error: "rate_limited" }, { status: 429 });
    }

    try {
      if (url.pathname === "/api/tasks" && request.method === "GET") {
        const { results } = await env.DB.prepare(
          "SELECT id, title, notes, summary, created_at FROM tasks ORDER BY created_at DESC LIMIT 50",
        ).all();
        return Response.json({ items: results });
      }

      if (url.pathname === "/api/tasks" && request.method === "POST") {
        const payload = (await request.json()) as { title?: string; notes?: string };
        const title = payload.title?.trim();
        if (!title) {
          return Response.json({ error: "title_required" }, { status: 400 });
        }
        const key = request.headers.get("Idempotency-Key");
        if (key !== null && (!key.trim() || key.length > 128)) {
          return Response.json({ error: "invalid_idempotency_key" }, { status: 400 });
        }
        const requestKey = key === null ? null : JSON.stringify([caller, key]);
        const taskId = crypto.randomUUID();
        const notes = payload.notes?.trim() ?? "";
        const inserted = await env.DB.prepare(
          `INSERT INTO tasks (id, title, notes, request_key, summary_pending)
           VALUES (?, ?, ?, ?, 1)
           ON CONFLICT(request_key) DO NOTHING RETURNING id`,
        )
          .bind(taskId, title, notes, requestKey)
          .first();

        if (!inserted) {
          const existing = await env.DB.prepare(
            "SELECT id, title, notes FROM tasks WHERE request_key = ?",
          )
            .bind(requestKey)
            .first<{ id: string; title: string; notes: string }>();
          if (!existing || existing.title !== title || existing.notes !== notes) {
            return Response.json({ error: "idempotency_conflict" }, { status: 409 });
          }
          return Response.json(existing, { status: 201 });
        }

        await enqueueSummary(env, taskId);
        return Response.json({ id: taskId, title, notes }, { status: 201 });
      }

      return Response.json({ error: "not_found" }, { status: 404 });
    } catch (error) {
      return bindingErrorResponse(error);
    }
  },

  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    const { results } = await env.DB.prepare(
      "SELECT id FROM tasks WHERE summary_pending = 1 ORDER BY created_at LIMIT 10",
    ).all<{ id: string }>();
    for (const task of results) {
      await enqueueSummary(env, task.id);
    }
  },

  async queue(batch: MessageBatch<SummaryJob>, env: Env): Promise<void> {
    for (const message of batch.messages) {
      try {
        const row = await env.DB.prepare(
          "SELECT title, notes FROM tasks WHERE id = ? AND summary IS NULL",
        )
          .bind(message.body.taskId)
          .first<{ title: string; notes: string }>();

        if (!row) {
          message.ack();
          continue;
        }

        const aiResult = await env.AI.run(
          "default",
          {
            messages: [
              {
                role: "system",
                content: "Summarize the task in one concise Traditional Chinese sentence.",
              },
              { role: "user", content: `${row.title}\n${row.notes}` },
            ],
          },
          { shape: "openai" },
        );

        const summary = aiResult.choices?.[0]?.message?.content?.trim() ?? row.title;
        await env.DB.prepare(
          "UPDATE tasks SET summary = ?, summary_pending = 0 WHERE id = ? AND summary IS NULL",
        )
          .bind(summary, message.body.taskId)
          .run();
        message.ack();
      } catch {
        message.retry({ delaySeconds: 30 });
      }
    }
  },
};

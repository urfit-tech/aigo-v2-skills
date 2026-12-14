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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }

    const rateKey = request.headers.get("x-aigo-user-id") ?? "anonymous";
    const { success } = await env.API_LIMITER.limit({ key: rateKey });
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
        const taskId = crypto.randomUUID();
        const notes = payload.notes?.trim() ?? "";
        await env.DB.prepare("INSERT INTO tasks (id, title, notes) VALUES (?, ?, ?)")
          .bind(taskId, title, notes)
          .run();
        await env.SUMMARY_QUEUE.send({ taskId });
        return Response.json({ id: taskId, title, notes }, { status: 201 });
      }

      return Response.json({ error: "not_found" }, { status: 404 });
    } catch (error) {
      return bindingErrorResponse(error);
    }
  },

  async queue(batch: MessageBatch<SummaryJob>, env: Env): Promise<void> {
    for (const message of batch.messages) {
      try {
        const row = await env.DB.prepare("SELECT title, notes FROM tasks WHERE id = ?")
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
              { role: "system", content: "Summarize the task in one concise Traditional Chinese sentence." },
              { role: "user", content: `${row.title}\n${row.notes}` },
            ],
          },
          { shape: "openai" },
        );

        const summary = aiResult.choices?.[0]?.message?.content?.trim() ?? row.title;
        await env.DB.prepare("UPDATE tasks SET summary = ? WHERE id = ?")
          .bind(summary, message.body.taskId)
          .run();
        message.ack();
      } catch {
        message.retry({ delaySeconds: 30 });
      }
    }
  },
};

import { DurableObject } from "cloudflare:workers";

interface RoomNamespace extends DurableObjectNamespace<CollabRoom> {
  getByName(name: string): DurableObjectStub<CollabRoom>;
  orange: {
    fork(
      sourceId: DurableObjectId,
      options: { name: string },
    ): Promise<DurableObjectStub<CollabRoom>>;
  };
}

interface Env {
  ROOM: RoomNamespace;
}

interface SocketSession {
  memberId: string;
  joinedAt: number;
}

export class CollabRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        author TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at INTEGER NOT NULL
      )
    `);
  }

  async postEvent(author: string, body: string) {
    const createdAt = Date.now();
    this.ctx.storage.sql.exec(
      "INSERT INTO events (author, body, created_at) VALUES (?, ?, ?)",
      author,
      body,
      createdAt,
    );
    const payload = JSON.stringify({ type: "event", author, body, createdAt });
    for (const socket of this.ctx.getWebSockets("room")) {
      socket.send(payload);
    }
    await this.ctx.storage.setAlarm(createdAt + 3_600_000);
    return { author, body, createdAt };
  }

  async listRecent(limit = 50) {
    const safeLimit = Math.min(Math.max(limit, 1), 200);
    return this.ctx.storage.sql
      .exec(
        "SELECT id, author, body, created_at FROM events ORDER BY id DESC LIMIT ?",
        safeLimit,
      )
      .toArray();
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return Response.json({ error: "websocket_upgrade_required" }, { status: 426 });
    }
    const memberId =
      request.headers.get("x-aigo-user-id") ??
      new URL(request.url).searchParams.get("member") ??
      "guest";

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, ["room"]);
    server.serializeAttachment({ memberId, joinedAt: Date.now() } satisfies SocketSession);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const session = ws.deserializeAttachment() as SocketSession | null;
    const text = typeof message === "string" ? message : new TextDecoder().decode(message);
    await this.postEvent(session?.memberId ?? "guest", text);
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    ws.close(code, reason);
  }

  async alarm(): Promise<void> {
    const cutoff = Date.now() - 7 * 24 * 3_600_000;
    this.ctx.storage.sql.exec("DELETE FROM events WHERE created_at < ?", cutoff);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const match = /^\/rooms\/([a-zA-Z0-9_-]+)(?:\/(ws|events|fork))?$/.exec(url.pathname);
    if (!match) {
      return Response.json({ error: "not_found" }, { status: 404 });
    }

    const [, roomName, action] = match;
    const stub = env.ROOM.getByName(roomName);

    if (action === "ws") {
      return stub.fetch(request);
    }

    if (action === "events" && request.method === "GET") {
      const items = await stub.listRecent(50);
      return Response.json({ room: roomName, items });
    }

    if (action === "events" && request.method === "POST") {
      const body = (await request.json()) as { author?: string; body?: string };
      if (!body.body?.trim()) {
        return Response.json({ error: "body_required" }, { status: 400 });
      }
      const author = request.headers.get("x-aigo-user-id") ?? body.author ?? "guest";
      const created = await stub.postEvent(author, body.body.trim());
      return Response.json(created, { status: 201 });
    }

    if (action === "fork" && request.method === "POST") {
      const body = (await request.json()) as { targetName?: string };
      if (!body.targetName?.trim()) {
        return Response.json({ error: "targetName_required" }, { status: 400 });
      }
      await env.ROOM.orange.fork(stub.id, { name: body.targetName.trim() });
      return Response.json({ forkedFrom: roomName, targetName: body.targetName.trim() });
    }

    return Response.json({ error: "method_not_allowed" }, { status: 405 });
  },
};

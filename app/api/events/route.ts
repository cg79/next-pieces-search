import { mkdirSync, watch } from "node:fs";
import { dataDir, workerAlive } from "../../../lib/store";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Watch shared files: the worker runs in a separate process from Next.js.
export async function GET(request: Request) {
  const host = request.headers.get("host") ?? "";
  if (!["127.0.0.1:3050", "localhost:3050"].includes(host))
    return new Response(null, { status: 403 });
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  let alive = await workerAlive();
  const encoder = new TextEncoder();
  let close = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let pending: ReturnType<typeof setTimeout> | undefined;
      const send = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          close();
        }
      };
      // Atomic saves and SQLite writes can emit several events for one change.
      const changed = () => {
        if (closed || pending) return;
        pending = setTimeout(() => {
          pending = undefined;
          send("data: changed\n\n");
        }, 100);
      };
      let checking = false;
      const checkWorker = async () => {
        if (closed || checking) return;
        checking = true;
        try {
          const next = await workerAlive();
          if (next !== alive) {
            alive = next;
            changed();
          }
        } finally {
          checking = false;
        }
      };
      const watcher = watch(dataDir, (_type, name) => {
        if (name === "heartbeat") void checkWorker();
        if (
          name === null ||
          /^[a-f0-9-]{36}\.job$/.test(name) ||
          name === "accounts" ||
          name === "search-log.sqlite" ||
          name === "search-log.sqlite-wal"
        ) changed();
      });
      // Detect a crash too: no file is removed when the worker is killed abruptly.
      // This checks only local metadata and sends nothing while status is unchanged.
      const health = setInterval(() => void checkWorker(), 5000);
      const keepAlive = setInterval(() => send(": ping\n\n"), 25_000);
      close = () => {
        if (closed) return;
        closed = true;
        watcher.close();
        clearTimeout(pending);
        clearInterval(health);
        clearInterval(keepAlive);
        request.signal.removeEventListener("abort", close);
        try {
          controller.close();
        } catch {
          // The consumer may have already cancelled the stream.
        }
      };
      watcher.on("error", close);
      request.signal.addEventListener("abort", close, { once: true });
      if (request.signal.aborted) close();
      else {
        // Refresh once on connection/reconnection, including changes missed offline.
        send("retry: 3000\ndata: ready\n\n");
        void checkWorker();
      }
    },
    cancel: () => close(),
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

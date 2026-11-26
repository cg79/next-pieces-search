import { mkdirSync, watch } from "node:fs";
import { dataDir } from "../../../lib/store";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Server-Sent Events: tells the page "something changed" (no data), so it refreshes only then.
// The worker already writes every change to a .job file, so watching the data folder is enough.
export function GET(request: Request) {
  const host = request.headers.get("host") ?? "";
  if (!["127.0.0.1:3050", "localhost:3050"].includes(host))
    return new Response(null, { status: 403 });
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const encoder = new TextEncoder();
  let close = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          close();
        }
      };
      const watcher = watch(dataDir, (type, name) => {
        // Job saves are renames onto <guid>.job. The heartbeat file is rewritten every 5 s;
        // only its creation/removal (worker started/stopped) matters.
        if (
          (name?.endsWith(".job") && !name.includes(".tmp")) ||
          (name === "heartbeat" && type === "rename")
        )
          send("data: changed\n\n");
      });
      const keepAlive = setInterval(() => send(": ping\n\n"), 25_000);
      close = () => {
        watcher.close();
        clearInterval(keepAlive);
        try {
          controller.close();
        } catch {}
      };
      request.signal.addEventListener("abort", close);
      send("data: ready\n\n");
    },
    cancel: () => close(),
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
    },
  });
}

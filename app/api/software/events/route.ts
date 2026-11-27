import { watch } from "node:fs";
import { dataDir } from "../../../../lib/store";
import { authorizeSoftwareRequest } from "../../../../lib/software/auth";
import { softwareSnapshot, softwareWorkerAlive } from "../../../../lib/software/store";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try { await authorizeSoftwareRequest(request); } catch { return new Response(null, { status: 403 }); }
  let alive = await softwareWorkerAlive();
  const encoder = new TextEncoder();
  let close = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let pending: ReturnType<typeof setTimeout> | undefined;
      let reading = false;
      let again = false;
      const send = (text: string) => { if (!closed) try { controller.enqueue(encoder.encode(text)); } catch { close(); } };
      const snapshot = async () => {
        if (closed) return;
        if (reading) { again = true; return; }
        reading = true;
        try { send(`data: ${JSON.stringify(await softwareSnapshot())}\n\n`); }
        catch { close(); }
        finally { reading = false; if (again && !closed) { again = false; void snapshot(); } }
      };
      const queue = () => {
        if (closed || pending) return;
        pending = setTimeout(() => { pending = undefined; void snapshot(); }, 100);
      };
      const watcher = watch(dataDir, (_kind, name) => { if (name === "software-requirements" || name?.endsWith(".software")) queue(); });
      const ping = setInterval(() => send(": ping\n\n"), 25_000);
      const health = setInterval(() => { void softwareWorkerAlive().then((next) => { if (next !== alive) { alive = next; queue(); } }); }, 5000);
      close = () => {
        if (closed) return; closed = true;
        watcher.close(); clearTimeout(pending); clearInterval(ping); clearInterval(health);
        request.signal.removeEventListener("abort", close);
        try { controller.close(); } catch {}
      };
      watcher.on("error", close);
      request.signal.addEventListener("abort", close, { once: true });
      if (request.signal.aborted) close(); else void snapshot();
    },
    cancel() { close(); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" } });
}

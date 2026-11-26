"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
// Refreshes the page when the worker changes something (SSE from /api/events).
// ponytail: if the stream drops, falls back to polling every 3 s until it reconnects.
export default function LiveStatus() {
  const router = useRouter();
  useEffect(() => {
    let last = 0;
    let pending: ReturnType<typeof setTimeout> | undefined;
    let poll: ReturnType<typeof setInterval> | undefined;
    const refresh = () => {
      if (document.hidden) return;
      // At most one refresh per second; a trailing one catches the last change.
      const wait = Math.max(0, last + 1000 - Date.now());
      if (pending) return;
      pending = setTimeout(() => {
        pending = undefined;
        last = Date.now();
        router.refresh();
      }, wait);
    };
    const source = new EventSource("/api/events");
    source.onmessage = () => {
      clearInterval(poll);
      poll = undefined;
      refresh();
    };
    source.onerror = () => {
      poll ??= setInterval(refresh, 3000);
    };
    const visible = () => !document.hidden && refresh();
    document.addEventListener("visibilitychange", visible);
    return () => {
      source.close();
      clearInterval(poll);
      clearTimeout(pending);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [router]);
  return null;
}

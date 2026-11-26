"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
// Refreshes the page when the worker changes something (SSE from /api/events).
// EventSource reconnects automatically; no periodic page refresh is needed.
export default function LiveStatus() {
  const router = useRouter();
  useEffect(() => {
    let last = 0;
    let pending: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (document.hidden) return;
      // At most one refresh per second; a trailing one catches the last change.
      const wait = Math.max(0, last + 1000 - Date.now());
      if (pending) return;
      pending = setTimeout(() => {
        pending = undefined;
        if (document.hidden) return;
        last = Date.now();
        router.refresh();
      }, wait);
    };
    const source = new EventSource("/api/events");
    // The server also sends a message on reconnect to catch changes missed offline.
    source.onmessage = refresh;
    const visible = () => !document.hidden && refresh();
    document.addEventListener("visibilitychange", visible);
    return () => {
      source.close();
      clearTimeout(pending);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [router]);
  return null;
}

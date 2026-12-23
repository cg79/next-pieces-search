"use client";
import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
// Refreshes the page when the worker changes something (SSE from /api/events).
// No timer: a change refreshes right away; changes that arrive while a refresh is rendering
// are merged into ONE more refresh when it finishes, so refreshes never overlap.
export default function LiveStatus() {
  const router = useRouter();
  const [rendering, startTransition] = useTransition();
  const dirty = useRef(false);
  const busy = useRef(false);
  const refresh = useRef(() => {});
  refresh.current = () => {
    if (document.hidden) return;
    if (busy.current) { dirty.current = true; return; }
    busy.current = true;
    startTransition(() => router.refresh());
  };
  useEffect(() => {
    if (rendering) return;
    busy.current = false;
    if (dirty.current) { dirty.current = false; refresh.current(); }
  }, [rendering]);
  useEffect(() => {
    const source = new EventSource("/api/events");
    // The server also sends a message on reconnect to catch changes missed offline.
    source.onmessage = () => refresh.current();
    const visible = () => !document.hidden && refresh.current();
    document.addEventListener("visibilitychange", visible);
    return () => {
      source.close();
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  return null;
}

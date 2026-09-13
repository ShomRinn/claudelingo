"use client";

import { useEffect } from "react";
import { flushOutbox, pendingAnswers } from "@/lib/answerOutbox";

/**
 * Досылает недоставленные ответы: при открытии приложения, при появлении
 * сети и при возврате на вкладку (телефон часто усыпляет страницу посреди
 * отправки). Ничего не рисует.
 */
export default function OutboxFlusher() {
  useEffect(() => {
    void flushOutbox();
    const onOnline = () => void flushOutbox();
    const onVisible = () => {
      if (document.visibilityState === "visible") void flushOutbox();
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    const poll = setInterval(() => {
      if (pendingAnswers() > 0) void flushOutbox();
    }, 30_000);
    return () => {
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(poll);
    };
  }, []);
  return null;
}

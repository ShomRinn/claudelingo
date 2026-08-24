"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(false);
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    }).catch(() => null);
    if (res?.status === 204) {
      router.replace("/");
      router.refresh();
      return;
    }
    setError(true);
    setBusy(false);
  }

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl bg-surface p-10 shadow-sm"
      >
        <p className="text-sm font-medium tracking-wide text-accent uppercase">
          Lietuvių treniruoklis
        </p>
        <h1 className="mt-2 font-heading text-2xl font-semibold">Вход</h1>
        <input
          type="password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Пароль"
          className={`mt-6 w-full rounded-lg border bg-background px-4 py-3 outline-none focus:border-accent ${
            error ? "border-danger" : "border-foreground/15"
          }`}
        />
        {error && (
          <p className="mt-2 text-sm text-danger">Не подошло. Попробуй ещё раз.</p>
        )}
        <button
          type="submit"
          disabled={busy || password.length === 0}
          className="mt-6 w-full rounded-lg bg-accent px-4 py-3 font-medium text-white transition-opacity disabled:opacity-50"
        >
          {busy ? "Проверяю…" : "Войти"}
        </button>
      </form>
    </main>
  );
}

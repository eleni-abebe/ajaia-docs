"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, messageOf } from "@/lib/client-api";
import type { User } from "@/lib/types";
import { Avatar } from "./Avatar";

export function SignIn({ users }: { users: User[] }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function signIn(userId: string) {
    setPending(userId);
    setError("");
    try {
      await api("POST", "/api/session", { userId });
      router.replace("/");
      router.refresh();
    } catch (e) {
      setError(messageOf(e));
      setPending(null);
    }
  }

  return (
    <main className="sign-in">
      <div className="sign-in-panel">
        <p className="brand">Ajaia Docs</p>
        <h1>Documents that know when an agreement has changed</h1>
        <p className="muted">
          Choose a demo account; there are no passwords. To see both sides of sharing at once, sign in to a
          second account in a private window.
        </p>
        <ul className="accounts">
          {users.map((user) => (
            <li key={user.id}>
              <button onClick={() => signIn(user.id)} disabled={pending !== null}>
                <Avatar user={user} />
                <span>
                  <strong>{user.name}</strong>
                  <span className="muted">{user.email}</span>
                </span>
                <span className="account-action">{pending === user.id ? "Signing in…" : "Sign in"}</span>
              </button>
            </li>
          ))}
        </ul>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </main>
  );
}

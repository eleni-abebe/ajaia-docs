"use client";

import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";
import type { User } from "@/lib/types";
import { Avatar } from "./Avatar";

/** `beforeSwitch` lets the editor finish saving; returning false cancels. */
export function Account({ user, beforeSwitch }: { user: User; beforeSwitch?: () => Promise<boolean> }) {
  const router = useRouter();

  async function switchAccount() {
    if (beforeSwitch && !(await beforeSwitch())) return;
    await api("DELETE", "/api/session").catch(() => {});
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="account">
      <Avatar user={user} />
      <span className="account-name">{user.name}</span>
      <button className="link-button" onClick={switchAccount}>Switch account</button>
    </div>
  );
}

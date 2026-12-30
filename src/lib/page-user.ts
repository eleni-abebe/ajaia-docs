import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSessionUser, SESSION_COOKIE } from "./session";
import type { User } from "./types";

export async function getPageUser(): Promise<User | null> {
  return getSessionUser((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function requirePageUser(): Promise<User> {
  return (await getPageUser()) ?? redirect("/login");
}

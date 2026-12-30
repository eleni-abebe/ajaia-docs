import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignIn } from "@/components/SignIn";
import { getPageUser } from "@/lib/page-user";
import { listUsers } from "@/lib/session";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (await getPageUser()) redirect("/");
  return <SignIn users={await listUsers()} />;
}

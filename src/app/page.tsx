import type { Metadata } from "next";
import { Dashboard } from "@/components/Dashboard";
import { requirePageUser } from "@/lib/page-user";

export const metadata: Metadata = { title: "Documents" };

export default async function HomePage() {
  return <Dashboard user={await requirePageUser()} />;
}

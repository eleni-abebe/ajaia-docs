import type { Metadata } from "next";
import { DocumentPage } from "@/components/DocumentPage";
import { requirePageUser } from "@/lib/page-user";
import { listUsers } from "@/lib/session";

export const metadata: Metadata = { title: "Document" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const [user, { id }, team] = await Promise.all([requirePageUser(), params, listUsers()]);
  // The team is small and seeded, so the share dialog can simply suggest everyone.
  return <DocumentPage key={id} id={id} user={user} team={team} />;
}

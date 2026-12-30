import { NextResponse } from "next/server";
import { handleAsUser, readJson } from "@/lib/api";
import { agreeToDecision, withdrawAgreement } from "@/lib/documents";
import { agreementBody } from "@/lib/validation";

type Params = { id: string; decisionId: string };

export const PUT = handleAsUser<Params>(async (request, user, { id, decisionId }) => {
  const { text } = await readJson(request, agreementBody);
  return NextResponse.json({ agreements: await agreeToDecision(user.id, id, decisionId, text) });
});

export const DELETE = handleAsUser<Params>(async (_request, user, { id, decisionId }) => {
  return NextResponse.json({ agreements: await withdrawAgreement(user.id, id, decisionId) });
});

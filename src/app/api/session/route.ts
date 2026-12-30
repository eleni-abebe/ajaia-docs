import { NextResponse, type NextRequest } from "next/server";
import { handle, readJson } from "@/lib/api";
import { createSession, deleteSession, SESSION_COOKIE, SESSION_SECONDS } from "@/lib/session";
import { signInBody } from "@/lib/validation";

const isHttps = (request: NextRequest) =>
  (request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol).startsWith("https");

export const POST = handle(async (request) => {
  const { userId } = await readJson(request, signInBody);
  const token = await createSession(userId);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps(request),
    path: "/",
    maxAge: SESSION_SECONDS,
  });
  return response;
});

export const DELETE = handle(async (request) => {
  await deleteSession(request.cookies.get(SESSION_COOKIE)?.value);
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(SESSION_COOKIE);
  return response;
});

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AppError } from "./errors";
import { getSessionUser, SESSION_COOKIE } from "./session";
import type { User } from "./types";
import { MAX_CONTENT_BYTES } from "./limits";

type Context<P> = { params: Promise<P> };

/** Turns thrown errors into JSON responses. Unexpected ones are logged and kept vague. */
export function handle<P>(fn: (request: NextRequest, params: P) => Promise<Response>) {
  return async (request: NextRequest, context: Context<P>): Promise<Response> => {
    try {
      return await fn(request, await context.params);
    } catch (error) {
      if (error instanceof AppError) {
        return NextResponse.json({ error: error.message, ...error.details }, { status: error.status });
      }
      console.error(error);
      return NextResponse.json({ error: "Something went wrong on the server." }, { status: 500 });
    }
  };
}

/** Like `handle`, but rejects requests without a valid session. */
export function handleAsUser<P>(fn: (request: NextRequest, user: User, params: P) => Promise<Response>) {
  return handle<P>(async (request, params) => {
    const user = await getSessionUser(request.cookies.get(SESSION_COOKIE)?.value);
    if (!user) throw new AppError(401, "Your session has ended. Sign in again.");
    return fn(request, user, params);
  });
}

/** Rejects an oversized body from its header, before spending memory on reading it. */
export function assertSize(request: NextRequest, maxBytes: number, message: string) {
  if (Number(request.headers.get("content-length")) > maxBytes) throw new AppError(413, message);
}

export async function readJson<T>(request: NextRequest, schema: z.ZodType<T>): Promise<T> {
  const tooLarge = "This document is too large to save.";
  assertSize(request, MAX_CONTENT_BYTES, tooLarge);
  const raw = await request.text();
  if (Buffer.byteLength(raw) > MAX_CONTENT_BYTES) throw new AppError(413, tooLarge); // The header is optional.
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new AppError(400, "The request body is not valid JSON.");
  }
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    // Union failures say "Invalid input"; surface the title rule when that is what broke.
    const nested = issue.code === "invalid_union" ? issue.errors.flat().find((i) => i.path[0] === "title") : null;
    throw new AppError(400, (nested ?? issue).message);
  }
  return result.data;
}

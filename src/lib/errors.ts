/** An error that is safe to show to the user, with the HTTP status to send. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const notFound = () =>
  new AppError(404, "This document doesn't exist, or you don't have access to it.");

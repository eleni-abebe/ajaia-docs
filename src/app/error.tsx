"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="message-page">
      <h1>The app couldn&apos;t load</h1>
      <p>The server ran into a problem, most likely with its database connection.</p>
      <button className="button primary" onClick={reset}>Try again</button>
    </main>
  );
}

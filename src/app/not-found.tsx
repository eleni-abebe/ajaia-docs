import Link from "next/link";

export default function NotFound() {
  return (
    <main className="message-page">
      <h1>This page doesn&apos;t exist</h1>
      <p>The address may be mistyped, or the page may have moved.</p>
      <Link className="button primary" href="/">Go to your documents</Link>
    </main>
  );
}

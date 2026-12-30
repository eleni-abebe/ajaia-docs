import type { User } from "@/lib/types";

const COLOURS = ["#7a3e8e", "#0b6e63", "#a8480f", "#2c56a8", "#9b2c4d", "#4a5a1f", "#5b4bb5"];

export function Avatar({ user }: { user: User }) {
  const index = [...user.id].reduce((sum, c) => sum + c.charCodeAt(0), 0) % COLOURS.length;
  const initials = user.name.split(" ").map((part) => part[0]).slice(0, 2).join("");
  return (
    <span className="avatar" style={{ background: COLOURS[index] }} aria-hidden="true">
      {initials}
    </span>
  );
}

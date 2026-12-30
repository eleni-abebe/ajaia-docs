"use client";

import { useEffect, useState } from "react";
import { messageOf } from "@/lib/client-api";
import { MAX_TITLE_LENGTH } from "@/lib/limits";

interface Props {
  title: string;
  canEdit: boolean;
  onRename: (title: string) => Promise<void>;
}

export function DocumentTitle({ title, canEdit, onRename }: Props) {
  const [value, setValue] = useState(title);
  const [error, setError] = useState("");

  useEffect(() => {
    setValue(title);
    document.title = `${title} - Ajaia Docs`;
  }, [title]);

  if (!canEdit) return <h1 className="document-title">{title}</h1>;

  async function commit() {
    const next = value.trim();
    setError("");
    if (!next || next === title) {
      setValue(title); // A blank name restores the old one.
      return;
    }
    try {
      await onRename(next);
    } catch (e) {
      setError(`Not renamed. ${messageOf(e)}`);
    }
  }

  return (
    <>
      <input
        className="document-title"
        aria-label="Document title"
        value={value}
        maxLength={MAX_TITLE_LENGTH}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}

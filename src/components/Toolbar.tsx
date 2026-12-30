"use client";

import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import {
  BadgeCheck, Bold, Italic, List, ListOrdered, Quote, Redo2, Strikethrough, Underline, Undo2, type LucideIcon,
} from "lucide-react";

type Level = 1 | 2 | 3;

export function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      style: ([1, 2, 3] as Level[]).find((level) => e.isActive("heading", { level })) ?? 0,
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      bullets: e.isActive("bulletList"),
      numbers: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      decision: e.isActive("decision"),
      canDecide: e.can().toggleDecision(),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });

  const chain = () => editor.chain().focus();
  const button = (label: string, Icon: LucideIcon, run: () => void, active?: boolean, disabled = false) => (
    <button
      type="button"
      className="tool"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()} // Keeps the text selection.
      onClick={run}
    >
      <Icon size={18} aria-hidden="true" />
    </button>
  );

  return (
    <div className="toolbar" role="toolbar" aria-label="Formatting">
      {button("Undo", Undo2, () => chain().undo().run(), undefined, !state.canUndo)}
      {button("Redo", Redo2, () => chain().redo().run(), undefined, !state.canRedo)}
      <span className="divider" />
      <select
        aria-label="Text style"
        value={state.style}
        onChange={(e) => {
          const level = Number(e.target.value);
          if (level === 0) chain().setParagraph().run();
          else chain().setHeading({ level: level as Level }).run();
        }}
      >
        <option value={0}>Normal text</option>
        <option value={1}>Heading 1</option>
        <option value={2}>Heading 2</option>
        <option value={3}>Heading 3</option>
      </select>
      <span className="divider" />
      {button("Bold", Bold, () => chain().toggleBold().run(), state.bold)}
      {button("Italic", Italic, () => chain().toggleItalic().run(), state.italic)}
      {button("Underline", Underline, () => chain().toggleUnderline().run(), state.underline)}
      {button("Strikethrough", Strikethrough, () => chain().toggleStrike().run(), state.strike)}
      <span className="divider" />
      {button("Bulleted list", List, () => chain().toggleBulletList().run(), state.bullets)}
      {button("Numbered list", ListOrdered, () => chain().toggleOrderedList().run(), state.numbers)}
      {button("Quote", Quote, () => chain().toggleBlockquote().run(), state.quote)}
      <span className="divider" />
      <button
        type="button"
        className="tool labelled"
        title={state.canDecide ? "Ask people to agree to this wording" : "Move to a normal paragraph to mark a decision"}
        aria-pressed={state.decision}
        disabled={!state.canDecide}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => chain().toggleDecision().run()}
      >
        <BadgeCheck size={18} aria-hidden="true" />
        Decision
      </button>
    </div>
  );
}

import { mergeAttributes, Node } from "@tiptap/core";
import type { Node as DocumentNode } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    decision: { toggleDecision: () => ReturnType };
  }
}

/** The wording people agree to. Formatting is ignored: bolding a word changes nothing. */
export const decisionText = (node: DocumentNode) =>
  node.textBetween(0, node.content.size, "\n", "\n").trim();

const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * Gives every decision its own id. Copying or splitting one must not copy the
 * agreements with it, so repeats are treated as new decisions.
 */
export const uniqueDecisionIds = () =>
  new Plugin({
    appendTransaction(transactions, _before, state) {
      if (!transactions.some((t) => t.docChanged)) return null;
      const seen = new Set<string>();
      const tr = state.tr;
      state.doc.descendants((node, position) => {
        if (node.type.name !== "decision") return !node.isTextblock;
        if (!node.attrs.id || seen.has(node.attrs.id)) tr.setNodeAttribute(position, "id", newId());
        else seen.add(node.attrs.id);
        return false;
      });
      return tr.docChanged ? tr : null;
    },
  });

/** A passage people can agree to, word for word. */
export const Decision = Node.create({
  name: "decision",
  group: "block",
  content: "paragraph+",
  defining: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-decision") || null,
        renderHTML: ({ id }) => ({ "data-decision": id ?? "" }),
      },
    };
  },
  parseHTML: () => [{ tag: "div[data-decision]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes), 0],

  addCommands() {
    return {
      toggleDecision:
        () =>
        ({ state, tr, dispatch, commands }) => {
          const { $from } = state.selection;
          for (let depth = $from.depth; depth > 0; depth--) {
            const node = $from.node(depth);
            if (node.type !== this.type) continue;
            // Remove the frame but keep everything inside it.
            if (dispatch) tr.replaceWith($from.before(depth), $from.after(depth), node.content);
            return true;
          }
          return commands.wrapIn(this.type);
        },
    };
  },
  addProseMirrorPlugins: () => [uniqueDecisionIds()],
});

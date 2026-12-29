import { Extension } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { Mark, type Node } from "@tiptap/pm/model";
import { Plugin, type EditorState, type Transaction } from "@tiptap/pm/state";
import type { RunProps } from "../../../ipc/types";
import { currentFormat, marksAtSelection } from "../../../shared/document/currentFormat";
import { selectedNodes, type Range } from "../../../shared/document/selection";
import { paragraphStyle, useDocumentInfo } from "../../../shared/state/documentInfo";
import { useFormatPainter, type PaintedFormat } from "../../../shared/state/painter";
import { marksFor, runProps } from "../runProps";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    formatPainter: {
      /** Picks up the formatting at the selection for the next click or selection. */
      pickFormat: (keep: boolean) => ReturnType;
      applyFormat: (format: PaintedFormat) => ReturnType;
    };
  }
}

const MARKS = ["runStyle", "bold", "italic", "strike", "underline"];

interface Paragraph extends Range {
  node: Node;
  pos: number;
  /** Selected with its end, which carries the formatting of the paragraph. */
  whole: boolean;
}

function selectedParagraphs({ doc, selection }: Pick<EditorState, "doc" | "selection">) {
  const found: Paragraph[] = [];
  selectedNodes(doc, selection, (node, pos, range) => {
    if (node.type.name !== "paragraph") return true;
    const [start, end] = [pos + 1, pos + 1 + node.content.size];
    const [from, to] = [Math.max(start, range.from), Math.min(end, range.to)];
    const whole = selection.empty || range.to > end || (from === start && to === end);
    found.push({ node, pos, from, to, whole });
    return false;
  });
  return found;
}

export function readFormat(state: EditorState): PaintedFormat {
  const { inherited } = currentFormat(state);
  const direct = runProps(marksAtSelection(state).map((m) => m.toJSON()));
  const [first] = selectedParagraphs(state);
  return {
    token: useDocumentInfo.getState().token,
    run: { ...inherited, ...direct },
    paragraph: first?.whole ? { ...first.node.attrs } : null,
  };
}

/** What has to be set on text of such a paragraph to make it look like `wanted`. */
function directRun(wanted: RunProps, style: string | null): RunProps {
  const { styles } = useDocumentInfo.getState();
  const own = styles.find((s) => s.kind === "character" && s.id === wanted.style)?.run;
  const base: RunProps = { ...paragraphStyle(styles, style)?.run, ...own };
  const { style: id, extra, highlight, vertAlign } = wanted;
  const run: RunProps = { style: id, extra, highlight, vertAlign };
  if (wanted.font !== base.font) run.font = wanted.font;
  if (wanted.fontAsian !== base.fontAsian) run.fontAsian = wanted.fontAsian;
  if (wanted.size !== base.size) run.size = wanted.size;
  // There is no value for "automatic", which is black on paper.
  if (wanted.color !== base.color) run.color = wanted.color ?? "000000";
  if (wanted.shading !== base.shading) run.shading = wanted.shading;
  for (const name of ["bold", "italic", "strike"] as const) {
    if (!!wanted[name] !== !!base[name]) run[name] = !!wanted[name];
  }
  const underline = wanted.underline ?? "none";
  if (underline !== (base.underline ?? "none")) run.underline = underline;
  return run;
}

/** The word a cursor is in or next to. */
function wordAt(node: Node, offset: number): [number, number] {
  const text = node.textBetween(0, node.content.size, undefined, "\ufffc");
  const before = /[\p{L}\p{M}\p{N}_]*$/u.exec(text.slice(0, offset))![0].length;
  const after = /^[\p{L}\p{M}\p{N}_]*/u.exec(text.slice(offset))![0].length;
  return [offset - before, offset + after];
}

function paint(tr: Transaction, format: PaintedFormat) {
  const { empty, $from } = tr.selection;
  const { schema } = tr.doc.type;
  for (const { node, pos, whole, ...range } of selectedParagraphs(tr)) {
    const paragraph = whole && format.paragraph;
    const attrs = paragraph ? { ...node.attrs, ...paragraph, bookmark: node.attrs.bookmark } : node.attrs;
    const run = directRun(format.run, attrs.style);
    const marks = marksFor(run).map((json) => Mark.fromJSON(schema, json));
    let { from, to } = range;
    if (empty) [from, to] = wordAt(node, $from.parentOffset).map((at) => pos + 1 + at);
    if (from < to) {
      for (const name of MARKS) tr.removeMark(from, to, schema.marks[name]);
      for (const mark of marks) tr.addMark(from, to, mark);
    }
    // List numbers and empty lines take their looks from the end of the paragraph.
    const mark = whole && (!empty || node.content.size === 0) ? run : attrs.mark;
    if (paragraph || mark !== node.attrs.mark) {
      const set = mark && Object.values(mark).some((v) => v !== undefined);
      tr.setNodeMarkup(pos, undefined, { ...attrs, mark: set ? mark : null });
    }
    if (empty && node.content.size === 0) tr.setStoredMarks(marks);
  }
}

export const FormatPainter = Extension.create({
  name: "formatPainter",

  addCommands: () => ({
    pickFormat:
      (keep) =>
      ({ state, dispatch }) => {
        if (dispatch) useFormatPainter.getState().start(readFormat(state), keep);
        return true;
      },
    applyFormat:
      (format) =>
      ({ tr }) => {
        paint(closeHistory(tr), format);
        return true;
      },
  }),

  addProseMirrorPlugins() {
    const { editor } = this;
    const apply = () => {
      const { format, keep, stop } = useFormatPainter.getState();
      if (!format || editor.isDestroyed || !editor.isEditable) return;
      if (format.token === useDocumentInfo.getState().token) editor.commands.applyFormat(format);
      if (!keep) stop();
    };
    return [
      new Plugin({
        props: {
          handleDOMEvents: {
            mousedown: (_, e) => {
              if (e.button !== 0 || !useFormatPainter.getState().format) return false;
              // A selection may end outside of the text. The editor reads it a moment later.
              window.addEventListener("mouseup", () => setTimeout(apply, 50), { once: true });
              return false;
            },
          },
        },
      }),
    ];
  },
});

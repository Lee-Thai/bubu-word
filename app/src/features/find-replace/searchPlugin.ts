import type { Editor } from "@tiptap/react";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { findMatches, type Match } from "./findMatches";

interface SearchState {
  query: string;
  matchCase: boolean;
  matches: Match[];
  /** Index of the highlighted match, or -1. */
  current: number;
}

const EMPTY: SearchState = { query: "", matchCase: false, matches: [], current: -1 };

export const searchKey = new PluginKey<SearchState>("search");

export const searchPlugin = () =>
  new Plugin<SearchState>({
    key: searchKey,
    state: {
      init: () => EMPTY,
      apply(tr, old) {
        const change = tr.getMeta(searchKey) as Partial<SearchState> | undefined;
        if (!change && !tr.docChanged) return old;
        const next = { ...old, ...change };
        if (tr.docChanged || next.query !== old.query || next.matchCase !== old.matchCase) {
          next.matches = findMatches(tr.doc, next.query, next.matchCase);
        }
        if (next.current >= next.matches.length) next.current = next.matches.length - 1;
        return next;
      },
    },
    props: {
      decorations(state) {
        const search = searchKey.getState(state);
        if (!search?.matches.length) return null;
        return DecorationSet.create(
          state.doc,
          search.matches.map(({ from, to }, i) =>
            Decoration.inline(from, to, {
              class: i === search.current ? "search-match search-current" : "search-match",
            }),
          ),
        );
      },
    },
  });

const stateOf = (editor: Editor) => searchKey.getState(editor.state) ?? EMPTY;

function select(editor: Editor, current: number) {
  const { state, view } = editor;
  const match = stateOf(editor).matches[current];
  const tr = state.tr.setMeta(searchKey, { current });
  if (match) tr.setSelection(TextSelection.create(state.doc, match.from, match.to));
  view.dispatch(tr);
  // The editor has no focus while typing in the panel, so it would not scroll itself.
  view.dom.querySelector(".search-current")?.scrollIntoView({ block: "center" });
}

/** Starts a search and goes to the first match after the cursor. */
export function search(editor: Editor, query: string, matchCase: boolean) {
  const { state, view } = editor;
  view.dispatch(state.tr.setMeta(searchKey, { query, matchCase, current: -1 }));
  const { matches } = stateOf(editor);
  if (matches.length === 0) return;
  const next = matches.findIndex((m) => m.from >= state.selection.from);
  select(editor, Math.max(0, next));
}

export function step(editor: Editor, direction: 1 | -1) {
  const { matches, current } = stateOf(editor);
  if (matches.length === 0) return;
  select(editor, (current + direction + matches.length) % matches.length);
}

/** Replaces the highlighted match and goes to the next one. */
export function replaceCurrent(editor: Editor, text: string) {
  const { matches, current } = stateOf(editor);
  const match = matches[current];
  if (!match) return;
  const { state, view } = editor;
  view.dispatch(state.tr.insertText(text, match.from, match.to));
  // The replacement may contain the query, so continue after it.
  const after = match.from + text.length;
  const left = stateOf(editor).matches;
  if (left.length === 0) return;
  select(editor, Math.max(0, left.findIndex((m) => m.from >= after)));
}

/** Replaces every match in one undo step and returns how many there were. */
export function replaceAll(editor: Editor, text: string): number {
  const { matches } = stateOf(editor);
  if (matches.length === 0) return 0;
  const { tr } = editor.state;
  // From the end, so earlier positions stay valid.
  for (const { from, to } of [...matches].reverse()) tr.insertText(text, from, to);
  editor.view.dispatch(tr);
  return matches.length;
}

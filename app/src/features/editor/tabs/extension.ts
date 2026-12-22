import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import type { TabStop } from "../../../ipc/types";
import { changedTabs } from "../../../shared/document/tabs";
import { onlyTyped } from "../extensions/spacing";
import { updateParagraphs } from "../extensions/paragraph";
import { layOutTabs, pageScale, tabCss } from "./layout";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    tabs: {
      /** Changes the tab stops of every paragraph in the selection. */
      changeTabs: (remove: number[], add: TabStop[]) => ReturnType;
    };
  }
}

const key = new PluginKey<DecorationSet>("tabs");

let lastId = 0;

/**
 * Places of tabs are rules of a style sheet. Changing the text itself while somebody
 * types would disturb input methods, and copies for printing get the same places.
 */
const rules = new Map<string, CSSStyleRule>();
let sheet: CSSStyleSheet | null = null;

function ruleOf(id: string): CSSStyleRule {
  let rule = rules.get(id);
  if (!rule) {
    sheet ??= document.head.appendChild(document.createElement("style")).sheet!;
    const index = sheet.insertRule(`.tab-${id} {}`, sheet.cssRules.length);
    rule = sheet.cssRules[index] as CSSStyleRule;
    rules.set(id, rule);
  }
  return rule;
}

function dropRule(id: string) {
  const rule = rules.get(id);
  if (!rule || !sheet) return;
  sheet.deleteRule([...sheet.cssRules].indexOf(rule));
  rules.delete(id);
}

/** Marks every tab. `ids` has those that are known already, by position. */
function tabDecorations(doc: Node, ids: Map<number, string>): DecorationSet {
  const found: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText) return;
    for (let i = node.text!.indexOf("\t"); i >= 0; i = node.text!.indexOf("\t", i + 1)) {
      const id = ids.get(pos + i) ?? String(++lastId);
      const attrs = { class: `tab tab-${id}` };
      found.push(Decoration.inline(pos + i, pos + i + 1, attrs, { id }));
    }
  });
  return DecorationSet.create(doc, found);
}

const layouts = new WeakMap<EditorView, () => void>();

/** Places all tabs of an editor again, after something else changed the width of its text. */
export const refreshTabs = (view: EditorView) => layouts.get(view)?.();

export const Tabs = Extension.create({
  name: "tabs",

  addCommands: () => ({
    changeTabs:
      (remove, add) =>
      ({ tr }) =>
        updateParagraphs(tr, (attrs) => ({ tabs: changedTabs(attrs, remove, add) })),
  }),

  addProseMirrorPlugins() {
    /** Another paragraph can change the width of a table column, for example. */
    let all = true;
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: (_, { doc }) => tabDecorations(doc, new Map()),
          apply: (tr, value) => {
            if (!tr.docChanged) return value;
            all ||= !onlyTyped(tr);
            const ids = new Map<number, string>();
            for (const { from, spec } of value.find()) {
              const { pos, deleted } = tr.mapping.mapResult(from, 1);
              if (!deleted) ids.set(pos, spec.id);
            }
            return tabDecorations(tr.doc, ids);
          },
        },
        props: { decorations: (state) => key.getState(state) },
        view: (view) => {
          let placed = new WeakSet<Node>();
          const layOut = () => {
            const scale = pageScale(view.dom);
            if (scale === 0) return;
            if (all) placed = new WeakSet();
            all = false;
            const paragraphs = new Set<HTMLElement>();
            for (const { from } of key.getState(view.state)!.find()) {
              const $from = view.state.doc.resolve(from);
              if (placed.has($from.parent)) continue;
              placed.add($from.parent);
              const dom = view.nodeDOM($from.before());
              if (dom instanceof HTMLElement) paragraphs.add(dom);
            }
            layOutTabs(paragraphs, scale, (span, look) => {
              const id = /tab-(\d+)/.exec(span.className)![1];
              const { style } = ruleOf(id);
              for (const [name, value] of Object.entries(tabCss(look))) style.setProperty(name, value);
            });
          };
          const refresh = () => {
            all = true;
            layOut();
          };
          layouts.set(view, refresh);
          let width = 0;
          const observer =
            typeof ResizeObserver === "undefined"
              ? null
              : new ResizeObserver(() => {
                  if (view.dom.offsetWidth === width) return;
                  width = view.dom.offsetWidth;
                  refresh();
                });
          observer?.observe(view.dom);
          return {
            update: (_, before) => {
              if (before.doc === view.state.doc) return;
              layOut();
              const used = new Set(key.getState(view.state)!.find().map((d) => d.spec.id));
              for (const d of key.getState(before)?.find() ?? []) {
                if (!used.has(d.spec.id)) dropRule(d.spec.id);
              }
            },
            destroy: () => {
              observer?.disconnect();
              for (const d of key.getState(view.state)?.find() ?? []) dropRule(d.spec.id);
            },
          };
        },
      }),
    ];
  },
});

import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { vi } from "../../shared/i18n/vi";
import { useEditorBridge } from "../../shared/state/editorBridge";
import { leaveRegion } from "../../shared/state/region";
import { useUi } from "../../shared/state/ui";
import { replaceAll, replaceCurrent, search, searchKey, searchPlugin, step } from "./searchPlugin";
import "./find-panel.css";

export function FindPanel() {
  const editor = useEditorBridge((s) => s.body);
  const open = useUi((s) => s.findPanel !== "closed");
  return editor && open ? <Panel editor={editor} /> : null;
}

/** Selected text is the most likely thing to search for. */
function selectedText({ state }: Editor): string {
  const { from, to, $from, $to } = state.selection;
  return $from.parent.isTextblock && $from.sameParent($to) ? state.doc.textBetween(from, to) : "";
}

function Panel({ editor }: { editor: Editor }) {
  const { findPanel, setFindPanel } = useUi();
  const [query, setQuery] = useState(() => selectedText(editor));
  const [matchCase, setMatchCase] = useState(false);
  const [replacement, setReplacement] = useState("");
  const [status, setStatus] = useState({ total: 0, current: 0 });
  const [replaced, setReplaced] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const t = vi.find;

  // Only the text is searched.
  useEffect(leaveRegion, []);

  useEffect(() => {
    editor.registerPlugin(searchPlugin());
    const update = () => {
      const state = searchKey.getState(editor.state);
      setStatus({ total: state?.matches.length ?? 0, current: (state?.current ?? -1) + 1 });
    };
    editor.on("transaction", update);
    return () => {
      editor.off("transaction", update);
      if (!editor.isDestroyed) editor.unregisterPlugin(searchKey);
    };
  }, [editor]);

  useEffect(() => {
    search(editor, query, matchCase);
    setReplaced(null);
  }, [editor, query, matchCase]);

  useEffect(() => input.current?.select(), [findPanel]);

  const close = () => {
    setFindPanel("closed");
    editor.commands.focus();
  };

  const summary = () => {
    if (replaced !== null) return t.replaced(replaced);
    if (!query) return "";
    return status.total === 0 ? t.none : t.position(status.current, status.total);
  };

  return (
    <div
      className="find-panel"
      role="search"
      aria-label={t.title}
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
    >
      <div className="find-row">
        <input
          ref={input}
          autoFocus
          aria-label={t.find}
          placeholder={t.find}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            // Enter also ends a word in some input methods.
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              step(editor, e.shiftKey ? -1 : 1);
            }
          }}
        />
        <button type="button" title={t.previous} aria-label={t.previous} onClick={() => step(editor, -1)}>
          ↑
        </button>
        <button type="button" title={t.next} aria-label={t.next} onClick={() => step(editor, 1)}>
          ↓
        </button>
        <button type="button" title={vi.common.close} aria-label={vi.common.close} onClick={close}>
          ✕
        </button>
      </div>
      {findPanel === "replace" && (
        <div className="find-row">
          <input
            aria-label={t.replaceWith}
            placeholder={t.replaceWith}
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                replaceCurrent(editor, replacement);
              }
            }}
          />
          <button type="button" disabled={!status.total} onClick={() => replaceCurrent(editor, replacement)}>
            {t.replace}
          </button>
          <button
            type="button"
            disabled={!status.total}
            onClick={() => setReplaced(replaceAll(editor, replacement))}
          >
            {t.replaceAll}
          </button>
        </div>
      )}
      <div className="find-row">
        <label>
          <input
            type="checkbox"
            checked={matchCase}
            onChange={(e) => setMatchCase(e.target.checked)}
          />
          {t.matchCase}
        </label>
        <span className="find-status" aria-live="polite">
          {summary()}
        </span>
      </div>
    </div>
  );
}

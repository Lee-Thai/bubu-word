import { useEffect, useState } from "react";
import { vi } from "../../shared/i18n/vi";
import { useEditorBridge } from "../../shared/state/editorBridge";
import { usePageRoom } from "../../shared/state/pageRoom";
import { useUi, ZOOM } from "../../shared/state/ui";
import { countText } from "./countText";
import "./status-bar.css";

/** Counting a long document on every key would slow typing down. */
const COUNT_DELAY = 300;

function useCounts() {
  const editor = useEditorBridge((s) => s.body);
  const [counts, setCounts] = useState({ words: 0, characters: 0 });
  useEffect(() => {
    if (!editor) return;
    let timer = 0;
    const count = () => setCounts(countText(editor.state.doc));
    const schedule = () => {
      clearTimeout(timer);
      timer = window.setTimeout(count, COUNT_DELAY);
    };
    count();
    editor.on("update", schedule);
    return () => {
      clearTimeout(timer);
      editor.off("update", schedule);
    };
  }, [editor]);
  return counts;
}

export function StatusBar() {
  const { words, characters } = useCounts();
  const count = usePageRoom((s) => s.pages.length);
  const page = usePageRoom((s) => Math.min(s.current, count - 1));
  const { zoom, setZoom } = useUi();
  const t = vi.status;
  return (
    <footer className="status-bar">
      <span>{t.page(page + 1, count)}</span>
      <span>{t.words(words)}</span>
      <span>{t.characters(characters)}</span>
      <span>{t.language}</span>
      <span className="status-spacer" />
      <button type="button" aria-label={t.zoomOut} title={t.zoomOut} onClick={() => setZoom(zoom - ZOOM.step)}>
        −
      </button>
      <input
        type="range"
        aria-label={t.zoom}
        min={ZOOM.min}
        max={ZOOM.max}
        step={ZOOM.step}
        value={zoom}
        onChange={(e) => setZoom(e.target.valueAsNumber)}
      />
      <button type="button" aria-label={t.zoomIn} title={t.zoomIn} onClick={() => setZoom(zoom + ZOOM.step)}>
        +
      </button>
      <button type="button" className="status-percent" title={t.zoomReset} onClick={() => setZoom(1)}>
        {Math.round(zoom * 100)}%
      </button>
    </footer>
  );
}

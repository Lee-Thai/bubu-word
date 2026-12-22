import { useState, type PointerEvent as ReactPointerEvent } from "react";
import type { Editor } from "@tiptap/react";
import type { TabAlign, TabStop } from "../../ipc/types";
import { rulerFormat } from "../../shared/document/indents";
import { twipsToPx } from "../../shared/document/units";
import { vi } from "../../shared/i18n/vi";
import { useUi } from "../../shared/state/ui";
import { useEditorValue } from "../../shared/state/useEditorValue";
import { handleAt, HANDLES, limited, moved, snap, type Area, type Handle } from "./positions";

const SHAPES: Record<Handle, string> = {
  first: "M.5 .5h8v3.5l-4 4-4-4z",
  hanging: "M.5 8V4l4-3.5 4 3.5v4z",
  left: "M.5 .5h8v4h-8z",
  right: "M.5 8V4l4-3.5 4 3.5v4z",
};

const TAB_SHAPES: Record<Exclude<TabAlign, "clear">, string> = {
  left: "M2 0v7h6",
  center: "M4.5 0v7M0 7h9",
  right: "M7 0v7H1",
  decimal: "M4.5 0v7M0 7h9M7.5 3v1.5",
  bar: "M4.5 0v8",
};

export function TabShape({ align }: { align: TabAlign }) {
  return (
    <svg width="9" height="9" viewBox="0 0 9 9" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d={align === "clear" ? "" : TAB_SHAPES[align]} />
    </svg>
  );
}

type Dragged =
  | { handle: Handle; at: number }
  /** `from` is null for a new stop. */
  | { tab: TabStop; from: number | null; at: number; gone: boolean };

interface Props {
  editor: Editor;
  area: Area;
  paper: number;
  zoom: number;
  newTab: TabAlign;
}

/** How far below or above the ruler a stop has to be dropped to go away. */
const AWAY = 20;

/** Indents and tab stops of the paragraph, to be dragged. Lies over the text area. */
export function Handles({ editor, area, paper, zoom, newTab }: Props) {
  const format = useEditorValue(editor, rulerFormat);
  const [dragged, setDragged] = useState<Dragged | null>(null);
  if (!format) return null;

  const width = area.right - area.left;
  const px = (twips: number) => twipsToPx(twips) * zoom;

  /** Follows the pointer until it is released. Escape gives up. */
  const drag = (
    e: ReactPointerEvent<HTMLElement>,
    start: Dragged | null,
    move: (at: number, e: PointerEvent) => Dragged,
    drop: (last: Dragged) => void,
  ) => {
    if (e.button !== 0) return;
    // Keeps the text selection.
    e.preventDefault();
    e.stopPropagation();
    const track = e.currentTarget.closest(".ruler-track")!;
    const at = (x: number) => ((x - track.getBoundingClientRect().left) / px(1));
    const offset = start ? at(e.clientX) - start.at : 0;
    let last = start ?? move(at(e.clientX), e.nativeEvent);
    let changed = start === null;
    setDragged(last);
    const onMove = (event: PointerEvent) => {
      if (!changed && Math.abs(event.clientX - e.clientX) < 3 && Math.abs(event.clientY - e.clientY) < 3) {
        return;
      }
      changed = true;
      last = move(at(event.clientX) - offset, event);
      setDragged(last);
    };
    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("keydown", onKey, true);
      setDragged(null);
    };
    const onUp = () => {
      stop();
      if (changed) drop(last);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      stop();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("keydown", onKey, true);
  };

  const dragHandle = (e: ReactPointerEvent<HTMLElement>, handle: Handle) =>
    drag(
      e,
      { handle, at: handleAt(handle, format, width) },
      (x, { altKey }) => ({
        handle,
        at: limited(handle, snap(x, [0, width], altKey), format, area, paper),
      }),
      ({ at }) => editor.commands.setParagraphProps(moved(handle, at, format, width)),
    );

  const dragTab = (e: ReactPointerEvent<HTMLElement>, tab: TabStop, from: number | null) => {
    const { top, bottom } = e.currentTarget.closest(".ruler")!.getBoundingClientRect();
    drag(
      e,
      from === null ? null : { tab, from, at: tab.pos, gone: false },
      (x, { clientY, altKey }) => ({
        tab,
        from,
        at: Math.min(paper - area.left, Math.max(-area.left, snap(x, [width], altKey))),
        gone: clientY < top - AWAY || clientY > bottom + AWAY,
      }),
      (last) => {
        if (!("tab" in last)) return;
        const remove = from === null ? [] : [from];
        editor.commands.changeTabs(remove, last.gone ? [] : [{ ...tab, pos: last.at }]);
      },
    );
  };

  /** Everything moves along that the handle will change. */
  const shown = { ...format };
  if (dragged && "handle" in dragged) {
    const { indentLeft, indentRight, indentFirst } = moved(dragged.handle, dragged.at, format, width);
    shown.left = indentLeft ?? shown.left;
    shown.right = indentRight ?? shown.right;
    shown.first = indentFirst ?? shown.first;
  }
  const tabs = format.tabs.map((tab) => ({ tab, at: tab.pos, from: tab.pos as number | null }));
  if (dragged && "tab" in dragged) {
    const index = tabs.findIndex((t) => t.from === dragged.from);
    if (index >= 0) tabs.splice(index, 1);
    if (!dragged.gone) tabs.push(dragged);
  }

  return (
    <div
      className="ruler-track"
      style={{ left: px(area.left), width: px(width) }}
      title={vi.ruler.addTab}
      onPointerDown={(e) => dragTab(e, { pos: 0, align: newTab }, null)}
      onMouseDown={(e) => e.preventDefault()}
    >
      {tabs.map(({ tab, at, from }) => (
        <span
          key={from ?? "new"}
          className="ruler-tab"
          style={{ left: px(at) }}
          title={vi.ruler.tabHint(tab.align === "clear" ? "" : vi.tabs.aligns[tab.align])}
          onPointerDown={(e) => dragTab(e, tab, from)}
          onDoubleClick={() => useUi.getState().setDialog("tabs")}
        >
          <TabShape align={tab.align} />
        </span>
      ))}
      {HANDLES.map((handle) => (
        <span
          key={handle}
          className={`ruler-handle ${handle}`}
          style={{ left: px(handleAt(handle, shown, width)) }}
          title={vi.ruler.hint(vi.ruler[handle])}
          onPointerDown={(e) => dragHandle(e, handle)}
        >
          <svg width="9" height="9" viewBox="0 0 9 9" aria-hidden>
            <path d={SHAPES[handle]} />
          </svg>
        </span>
      ))}
      {dragged && !("gone" in dragged && dragged.gone) && (
        <div className="ruler-guide" style={{ left: px(dragged.at) }} />
      )}
    </div>
  );
}

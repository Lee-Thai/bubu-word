import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Editor } from "@tiptap/react";
import type { TabAlign, TabLeader, TabStop } from "../../ipc/types";
import { rulerFormat } from "../../shared/document/indents";
import { fromCm, toCm } from "../../shared/document/length";
import { vi } from "../../shared/i18n/vi";
import { useEditorBridge } from "../../shared/state/editorBridge";
import { useUi } from "../../shared/state/ui";
import { Dialog } from "../../shared/ui/Dialog";

/** The furthest position Word accepts: 22 inches. */
const MAX = 31680;

interface Row extends Omit<TabStop, "pos"> {
  key: number;
  /** As typed. Unchanged text keeps the exact position. */
  text: string;
  before: number | null;
}

function positionOf({ text, before }: Row): number | null {
  if (before !== null && text === toCm(before)) return before;
  const pos = fromCm(text);
  return pos !== null && pos <= MAX ? pos : null;
}

/** All tab stops of the paragraph, with what fills the space before them. */
function TabsForm({ editor }: { editor: Editor }) {
  const t = vi.tabs;
  const [before] = useState(() => rulerFormat(editor.state)?.tabs ?? []);
  const nextKey = useRef(before.length);
  const [rows, setRows] = useState<Row[]>(() =>
    before.map(({ pos, ...stop }, key) => ({ ...stop, key, text: toCm(pos), before: pos })),
  );
  const [error, setError] = useState<string | null>(null);

  const change = (key: number, values: Partial<Row>) => {
    setError(null);
    setRows(rows.map((row) => (row.key === key ? { ...row, ...values } : row)));
  };

  const close = () => {
    // The page cannot take the focus while the dialog is still there.
    flushSync(() => useUi.getState().setDialog("none"));
    editor.view.focus();
  };

  const apply = () => {
    const stops: TabStop[] = [];
    for (const row of rows) {
      const pos = positionOf(row);
      if (pos === null) return setError(t.invalid(toCm(MAX)));
      if (stops.some((s) => s.pos === pos)) return setError(t.double);
      stops.push({ pos, align: row.align, ...(row.leader && { leader: row.leader }) });
    }
    close();
    const same = (a: TabStop, b: TabStop) =>
      a.pos === b.pos && a.align === b.align && a.leader === b.leader;
    const remove = before.filter((b) => !stops.some((s) => s.pos === b.pos)).map((b) => b.pos);
    const add = stops.filter((s) => !before.some((b) => same(b, s)));
    if (remove.length + add.length > 0) editor.commands.changeTabs(remove, add);
  };

  return (
    <Dialog
      title={t.title}
      onClose={close}
      actions={
        <>
          <button type="button" className="button" onClick={close}>
            {vi.common.cancel}
          </button>
          <button type="submit" form="tabs-form" className="button button-primary">
            {t.apply}
          </button>
        </>
      }
    >
      <p>{t.about}</p>
      <form
        id="tabs-form"
        className="tabs-form"
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <div className="tabs-rows">
          {rows.length === 0 ? (
            <p>{t.none}</p>
          ) : (
            <table className="tabs-table">
              <thead>
                <tr>
                  <th>{t.position}</th>
                  <th>{t.align}</th>
                  <th>{t.leader}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key}>
                    <td>
                      <input
                        inputMode="decimal"
                        aria-label={t.position}
                        aria-invalid={error !== null && positionOf(row) === null}
                        autoFocus={row.before === null}
                        value={row.text}
                        onChange={(e) => change(row.key, { text: e.target.value })}
                      />
                    </td>
                    <td>
                      <select
                        aria-label={t.align}
                        value={row.align}
                        onChange={(e) => change(row.key, { align: e.target.value as TabAlign })}
                      >
                        {Object.entries(t.aligns).map(([align, label]) => (
                          <option key={align} value={align}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        aria-label={t.leader}
                        value={row.leader ?? "none"}
                        onChange={(e) => {
                          const leader = e.target.value as TabLeader | "none";
                          change(row.key, { leader: leader === "none" ? undefined : leader });
                        }}
                      >
                        {Object.entries(t.leaders).map(([leader, label]) => (
                          <option key={leader} value={leader}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="ribbon-button"
                        title={t.remove}
                        aria-label={t.remove}
                        onClick={() => {
                          setError(null);
                          setRows(rows.filter((r) => r.key !== row.key));
                        }}
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <button
          type="button"
          className="button"
          onClick={() =>
            setRows([...rows, { key: nextKey.current++, text: "", before: null, align: "left" }])
          }
        >
          {t.add}
        </button>
        {error && (
          <p className="dialog-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}

export function TabsDialog() {
  const open = useUi((s) => s.dialog === "tabs");
  const editor = useEditorBridge((s) => s.editor);
  return open && editor ? <TabsForm editor={editor} /> : null;
}

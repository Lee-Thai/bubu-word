import { useEffect, useRef, useState } from "react";
import { vi } from "../../shared/i18n/vi";
import { useUi, type RibbonTab } from "../../shared/state/ui";
import "./menu.css";

export type MenuEntry = { label: string; hint?: string; onSelect: () => void } | "separator";

interface MenuProps {
  label: string;
  entries: MenuEntry[];
  open: boolean;
  onOpen: (open: boolean) => void;
}

function Menu({ label, entries, open, onOpen }: MenuProps) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) panel.current?.querySelector("button")?.focus();
  }, [open]);

  const move = (step: number) => {
    const items = [...(panel.current?.querySelectorAll("button") ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(at + step + items.length) % items.length]?.focus();
  };

  return (
    <div className="menu">
      <button
        type="button"
        className="menu-tab"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => onOpen(!open)}
      >
        {label}
      </button>
      {open && (
        <div
          ref={panel}
          role="menu"
          aria-label={label}
          className="menu-panel"
          onKeyDown={(e) => {
            if (e.key === "Escape") onOpen(false);
            else if (e.key === "ArrowDown") move(1);
            else if (e.key === "ArrowUp") move(-1);
            else return;
            e.preventDefault();
          }}
        >
          {entries.map((entry, i) =>
            entry === "separator" ? (
              <div key={i} role="separator" />
            ) : (
              <button
                key={entry.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  onOpen(false);
                  entry.onSelect();
                }}
              >
                <span>{entry.label}</span>
                <span className="menu-hint">{entry.hint}</span>
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

const LATER_TABS = [vi.menu.view];

interface Props {
  file: MenuEntry[];
  help: MenuEntry[];
  /** Table tools are only there while the cursor is in a table. */
  inTable: boolean;
  /** Picture tools are only there while a picture is selected. */
  inImage: boolean;
  /** The same for headers and footers, while one is being edited. */
  inRegion: boolean;
}

/** File and help menus, with the ribbon tabs between them. */
export function MenuBar({ file, help, inTable, inImage, inRegion }: Props) {
  const { tab, setTab } = useUi();
  const gone =
    (tab === "table" && !inTable) ||
    (tab === "image" && !inImage) ||
    (tab === "region" && !inRegion);
  const current = gone ? "home" : tab;
  const [open, setOpen] = useState<"file" | "help" | null>(null);
  const bar = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!bar.current?.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const menu = (id: "file" | "help", label: string, entries: MenuEntry[]) => (
    <Menu
      label={label}
      entries={entries}
      open={open === id}
      onOpen={(value) => setOpen(value ? id : null)}
    />
  );

  const ribbonTab = (id: RibbonTab) => (
    <button
      type="button"
      className="menu-tab"
      aria-current={current === id ? "page" : undefined}
      // Keeps the text selection in the editor.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => setTab(id)}
    >
      {vi.menu[id]}
    </button>
  );

  return (
    <nav className="menu-bar" ref={bar}>
      {menu("file", vi.menu.file, file)}
      {ribbonTab("home")}
      {ribbonTab("insert")}
      {ribbonTab("layout")}
      {ribbonTab("references")}
      {LATER_TABS.map((label) => (
        <button key={label} type="button" className="menu-tab" disabled title={vi.menu.later}>
          {label}
        </button>
      ))}
      {inRegion && ribbonTab("region")}
      {inTable && ribbonTab("table")}
      {inImage && ribbonTab("image")}
      {menu("help", vi.menu.help, help)}
    </nav>
  );
}

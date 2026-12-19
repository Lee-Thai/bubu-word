import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { listFonts } from "../../ipc/system";
import { vi } from "../../shared/i18n/vi";
import { searchFonts } from "./fontSearch";

const FALLBACK_FONTS = ["Arial", "Times New Roman"];

interface Props {
  font: string;
  onPick: (font: string) => void;
  onCancel: () => void;
}

/** Font name field. Opens the list of fonts and narrows it down while typing. */
export function FontNameBox({ font, onPick, onCancel }: Props) {
  const [fonts, setFonts] = useState(FALLBACK_FONTS);
  const [open, setOpen] = useState(false);
  /** Null until something is typed: the field then shows the current font. */
  const [typed, setTyped] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();

  // A font the document uses may be missing on this computer.
  const all = fonts.includes(font) ? fonts : [font, ...fonts];
  const found = searchFonts(all, typed ?? "");

  useEffect(() => {
    listFonts().then(setFonts, () => {});
  }, []);
  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView?.({ block: "nearest" });
  }, [open, active, typed]);

  const show = () => {
    setTyped(null);
    setActive(all.indexOf(font));
    setOpen(true);
  };
  const hide = () => {
    setOpen(false);
    setTyped(null);
  };
  const pick = (name: string) => {
    hide();
    onPick(name);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    // Enter and the arrows belong to the input method while it composes a word.
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return show();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive(Math.max(0, Math.min(found.length - 1, active + step)));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (open && found[active]) pick(found[active]);
    } else if (e.key === "Escape") {
      hide();
      onCancel();
    }
  };

  return (
    <div className="popover font-name-box">
      <input
        className="font-name"
        role="combobox"
        aria-label={vi.ribbon.fontName}
        title={vi.ribbon.fontName}
        aria-expanded={open}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={open && found[active] ? `${id}-${active}` : undefined}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        value={typed ?? font}
        onFocus={(e) => {
          e.target.select();
          show();
        }}
        onMouseDown={(e) => {
          if (document.activeElement === e.currentTarget) {
            if (!open) show();
            return;
          }
          // The click would put a cursor in the name that focusing has just selected.
          e.preventDefault();
          e.currentTarget.focus();
        }}
        onChange={(e) => {
          setTyped(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        onBlur={hide}
      />
      <span className="font-name-arrow" aria-hidden="true">
        ▾
      </span>
      {open && (
        // Keeps the focus, and with it the list, while clicking or scrolling.
        <div className="popover-panel" onMouseDown={(e) => e.preventDefault()}>
          <ul className="font-name-list" id={id} role="listbox" ref={list}>
            {found.map((name, index) => (
              <li
                key={name}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === active}
                onClick={() => pick(name)}
              >
                {name}
              </li>
            ))}
          </ul>
          {found.length === 0 && <p className="font-name-none">{vi.ribbon.fontNotFound}</p>}
        </div>
      )}
    </div>
  );
}

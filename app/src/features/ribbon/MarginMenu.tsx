import { useState, type FormEvent } from "react";
import type { PageSetup } from "../../ipc/types";
import { MARGINS, maxMargin, type Margins } from "../../shared/document/page";
import { vi } from "../../shared/i18n/vi";
import { changeLayout } from "../../shared/state/region";
import { fromCm, toCm } from "../../shared/document/length";
import { RibbonButton } from "./RibbonButton";

const SIDES = ["marginTop", "marginBottom", "marginLeft", "marginRight"] as const;
const PRESETS = Object.keys(MARGINS) as (keyof typeof MARGINS)[];

/** Files round margins in different ways. */
const same = (a: Margins, b: Margins) => SIDES.every((side) => Math.abs(a[side] - b[side]) <= 5);

export function MarginMenu({ page, close }: { page: PageSetup; close: () => void }) {
  const t = vi.layout;
  const apply = (margins: Margins) => {
    changeLayout((now) => ({ page: { ...now.page, ...margins } }));
    close();
  };
  return (
    <div className="layout-menu">
      {PRESETS.map((name) => {
        const margins = MARGINS[name];
        return (
          <RibbonButton
            key={name}
            label={t.presets[name]}
            className="layout-option"
            active={same(margins, page)}
            onClick={() => apply(margins)}
          >
            <strong>{t.presets[name]}</strong>
            <span>
              {SIDES.map((side) => `${t.sides[side]} ${toCm(margins[side])}`).join(" · ")}
            </span>
          </RibbonButton>
        );
      })}
      <CustomMargins page={page} onApply={apply} />
    </div>
  );
}

function CustomMargins({ page, onApply }: { page: PageSetup; onApply: (m: Margins) => void }) {
  const t = vi.layout;
  const [typed, setTyped] = useState(
    () => Object.fromEntries(SIDES.map((side) => [side, toCm(page[side])])) as Record<keyof Margins, string>,
  );
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const margins = {} as Margins;
    for (const side of SIDES) {
      // What nobody touched stays exact.
      const value = typed[side] === toCm(page[side]) ? page[side] : fromCm(typed[side]);
      if (value === null) return setError(t.marginInvalid);
      margins[side] = value;
    }
    const next = { ...page, ...margins };
    for (const side of SIDES) {
      const max = maxMargin(next, side);
      if (margins[side] > max) {
        // A single wrong number is the likely mistake, so the largest margin is named.
        const pair = side === "marginTop" || side === "marginBottom"
          ? (["marginTop", "marginBottom"] as const)
          : (["marginLeft", "marginRight"] as const);
        const widest = margins[pair[0]] >= margins[pair[1]] ? pair[0] : pair[1];
        const room = Math.max(0, maxMargin(next, widest));
        return setError(t.marginTooWide(t.sides[widest], toCm(room)));
      }
    }
    onApply(margins);
  };

  return (
    <form className="margin-form" onSubmit={submit} noValidate>
      <h2>{t.custom}</h2>
      {SIDES.map((side) => (
        <label key={side} className="size-field">
          {t.sides[side]}
          <input
            inputMode="decimal"
            value={typed[side]}
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              setTyped({ ...typed, [side]: e.target.value });
              setError(null);
            }}
          />
        </label>
      ))}
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="button button-primary">
        {t.apply}
      </button>
    </form>
  );
}

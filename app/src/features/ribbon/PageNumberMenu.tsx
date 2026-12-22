import type { HeaderFooter, PageSetup } from "../../ipc/types";
import {
  findPageNumbers,
  hidesFirstNumber,
  NUMBER_STYLES,
  type PageNumbers,
  REGIONS,
  removePageNumbers,
  withPageNumbers,
} from "../../shared/document/headers";
import { vi } from "../../shared/i18n/vi";
import { changeLayout } from "../../shared/state/region";
import { Popover } from "../../shared/ui/Popover";
import { LayoutIcon } from "./LayoutIcon";
import { RibbonButton } from "./RibbonButton";

const ALIGNMENTS = ["left", "center", "right"] as const;
const MAX_START = 9999;

interface Props {
  page: PageSetup;
  headers: HeaderFooter[];
}

export function PageNumberButton(props: Props) {
  const t = vi.pageNumber;
  return (
    <Popover
      label={t.title}
      className="ribbon-button ribbon-large"
      button={
        <>
          <LayoutIcon shape="number" />
          {t.title}
        </>
      }
    >
      {() => <PageNumberMenu {...props} />}
    </Popover>
  );
}

export function PageNumberMenu({ page, headers }: Props) {
  const t = vi.pageNumber;
  const numbers = findPageNumbers(headers);
  const hidden = numbers !== null && hidesFirstNumber({ page, headers }, numbers.region);

  const apply = (change: Partial<PageNumbers>, hideFirst = hidden) =>
    changeLayout((now) => {
      const old = findPageNumbers(now.headers);
      const next: PageNumbers = { region: "footer", align: "center", style: "plain", ...old, ...change };
      return withPageNumbers(now, next, hideFirst, t.word);
    });

  return (
    <div className="layout-menu">
      <h2>{t.place}</h2>
      {REGIONS.map((region) => (
        <div key={region} className="ribbon-row" role="group" aria-label={vi.regions.names[region]}>
          <span className="layout-row-label">{vi.regions.names[region]}</span>
          {ALIGNMENTS.map((align) => (
            <RibbonButton
              key={align}
              label={vi.pageNumber.aligns[align]}
              active={numbers?.region === region && numbers.align === align}
              onClick={() => apply({ region, align })}
            />
          ))}
        </div>
      ))}
      <RibbonButton
        label={t.office}
        active={hidden && numbers.region === "header" && numbers.align === "center" && numbers.style === "plain"}
        onClick={() => apply({ region: "header", align: "center", style: "plain" }, true)}
      />
      <h2>{t.style}</h2>
      <div className="ribbon-row" role="group" aria-label={t.style}>
        {NUMBER_STYLES.map((style) => (
          <RibbonButton
            key={style}
            label={t.styles[style]}
            active={numbers?.style === style}
            onClick={() => apply({ style })}
          />
        ))}
      </div>
      <label className="layout-check">
        <input
          type="checkbox"
          disabled={!numbers}
          checked={hidden}
          onChange={(e) => apply({}, e.target.checked)}
        />
        {t.hideFirst}
      </label>
      <label className="size-field">
        {t.start}
        <input
          type="number"
          min={0}
          max={MAX_START}
          value={page.numberStart ?? 1}
          onChange={(e) => {
            const value = e.target.valueAsNumber;
            if (!Number.isInteger(value) || value < 0 || value > MAX_START) return;
            changeLayout((now) => ({ page: { ...now.page, numberStart: value } }));
          }}
        />
      </label>
      <RibbonButton
        label={t.remove}
        disabled={!numbers}
        onClick={() => changeLayout((now) => ({ headers: removePageNumbers(now.headers) }))}
      />
    </div>
  );
}

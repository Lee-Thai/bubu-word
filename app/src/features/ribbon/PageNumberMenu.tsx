import {
  findPageNumbers,
  hidesFirstNumber,
  NUMBER_STYLES,
  type PageNumbers,
  REGIONS,
  removePageNumbers,
  withPageNumbers,
} from "../../shared/document/headers";
import { firstWithSameHeaders, headersOf } from "../../shared/document/sections";
import { vi } from "../../shared/i18n/vi";
import { useDocumentInfo } from "../../shared/state/documentInfo";
import { changeLayout } from "../../shared/state/region";
import { Popover } from "../../shared/ui/Popover";
import { LayoutIcon } from "./LayoutIcon";
import { RibbonButton } from "./RibbonButton";

const ALIGNMENTS = ["left", "center", "right"] as const;
const MAX_START = 9999;

export function PageNumberButton() {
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
      {() => <PageNumberMenu />}
    </Popover>
  );
}

export function PageNumberMenu() {
  const t = vi.pageNumber;
  const sections = useDocumentInfo((s) => s.sections);
  const section = useDocumentInfo((s) => s.section);
  if (!sections[section]) return null;
  const { page } = sections[section];
  // Sections with the same headers have the same numbers, from the first of them on.
  const first = firstWithSameHeaders(sections, section);
  const headers = headersOf(sections, first);
  const numbers = findPageNumbers(headers);
  const hidden = numbers !== null && hidesFirstNumber({ page: sections[first].page, headers }, numbers.region);
  const goesOn = section > 0 && page.numberStart === undefined;

  const startAt = (numberStart: number | undefined) =>
    changeLayout(({ page: { numberStart: _, ...rest } }) => ({
      page: { ...rest, ...(numberStart !== undefined && { numberStart }) },
    }));

  const apply = (change: Partial<PageNumbers>, hideFirst = hidden) =>
    changeLayout((now) => {
      const old = findPageNumbers(now.headers);
      const next: PageNumbers = { region: "footer", align: "center", style: "plain", ...old, ...change };
      return withPageNumbers(now, next, hideFirst, t.word);
    }, "numbers");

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
      {section > 0 && (
        <label className="layout-check">
          <input
            type="checkbox"
            checked={goesOn}
            onChange={(e) => startAt(e.target.checked ? undefined : 1)}
          />
          {t.goOn}
        </label>
      )}
      <label className="size-field">
        {t.start}
        <input
          type="number"
          min={0}
          max={MAX_START}
          disabled={goesOn}
          value={goesOn ? "" : (page.numberStart ?? 1)}
          onChange={(e) => {
            const value = e.target.valueAsNumber;
            if (!Number.isInteger(value) || value < 0 || value > MAX_START) return;
            startAt(value);
          }}
        />
      </label>
      <RibbonButton
        label={t.remove}
        disabled={!numbers}
        onClick={() => changeLayout((now) => ({ headers: removePageNumbers(now.headers) }), "numbers")}
      />
    </div>
  );
}

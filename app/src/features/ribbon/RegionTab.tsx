import type { Editor } from "@tiptap/react";
import type { PageSetup, Pages, Region } from "../../ipc/types";
import { REGIONS } from "../../shared/document/headers";
import { vi } from "../../shared/i18n/vi";
import { useDocumentInfo } from "../../shared/state/documentInfo";
import { showMessage } from "../../shared/state/errorDialog";
import {
  changeLayout,
  enterRegion,
  isLinked,
  leaveRegion,
  linkRegion,
  type RegionPlace,
  type RegionRef,
} from "../../shared/state/region";
import { LayoutIcon } from "./LayoutIcon";
import { fromCm, toCm } from "../../shared/document/length";
import { PageNumberButton } from "./PageNumberMenu";
import { RibbonButton, RibbonGroup } from "./RibbonButton";
import { SizeField } from "./SizeField";

const DISTANCES = { header: "headerDistance", footer: "footerDistance" } as const;

/** More would leave no room for text between header and footer. */
const maxDistance = (page: PageSetup) => Math.round(page.height / 3);

function setDistance(region: Region, page: PageSetup, value: string): boolean {
  const distance = fromCm(value);
  if (distance === null || distance > maxDistance(page)) {
    const t = vi.regions;
    if (value.trim() !== "") showMessage(t.distanceInvalid, t.distanceRange(toCm(maxDistance(page))));
    return false;
  }
  changeLayout((now) => ({ page: { ...now.page, [DISTANCES[region]]: distance } }));
  return true;
}

/** Switches between a first page of its own and the same on all pages. */
function setTitlePage(titlePage: boolean, { region, pages }: RegionRef) {
  changeLayout((now) => ({ page: { ...now.page, titlePage } }));
  // Stay with one that is still in use.
  if (titlePage && region === "header" && pages === "default") enterRegion(region, "first");
  if (!titlePage && pages === "first") enterRegion(region, "default");
}

interface Props {
  editor: Editor;
  active: RegionPlace;
}

/** Tools for the header or footer that is being edited. */
export function RegionTab({ editor, active }: Props) {
  const page = useDocumentInfo((s) => s.page);
  const evenAndOdd = useDocumentInfo((s) => s.evenAndOdd);
  if (!page) return null;
  const t = vi.regions;

  const used: Pages[] = ["default"];
  if (page.titlePage) used.unshift("first");
  if (evenAndOdd) used.push("even");

  return (
    <>
      <RibbonGroup label={t.insert}>
        <PageNumberButton />
        <div className="ribbon-column">
          <RibbonButton
            label={t.currentNumber}
            onClick={() => editor.chain().focus().insertPageField("PAGE").run()}
          />
          <RibbonButton
            label={t.totalNumber}
            onClick={() => editor.chain().focus().insertPageField("NUMPAGES").run()}
          />
        </div>
      </RibbonGroup>
      <RibbonGroup label={t.goTo}>
        <div className="ribbon-column">
          {REGIONS.map((region) => (
            <RibbonButton
              key={region}
              label={t.names[region]}
              active={active.region === region}
              onClick={() => active.region !== region && enterRegion(region)}
            />
          ))}
        </div>
        {used.length > 1 && (
          <div className="ribbon-column">
            {used.map((pages) => (
              <RibbonButton
                key={pages}
                label={t.pages[pages]}
                active={active.pages === pages}
                onClick={() => active.pages !== pages && enterRegion(active.region, pages)}
              />
            ))}
          </div>
        )}
      </RibbonGroup>
      <RibbonGroup label={t.options}>
        <div className="ribbon-column">
          <label className="layout-check">
            <input
              type="checkbox"
              checked={page.titlePage}
              onMouseDown={(e) => e.preventDefault()}
              onChange={(e) => setTitlePage(e.target.checked, active)}
            />
            {t.firstDiffers}
          </label>
          {active.section > 0 && (
            <label className="layout-check">
              <input
                type="checkbox"
                checked={isLinked(active)}
                onMouseDown={(e) => e.preventDefault()}
                onChange={(e) => linkRegion(e.target.checked)}
              />
              {t.linked}
            </label>
          )}
        </div>
      </RibbonGroup>
      <RibbonGroup label={t.distance}>
        <div className="ribbon-column">
          {REGIONS.map((region) => (
            <SizeField
              key={region}
              label={t.names[region]}
              value={toCm(page[DISTANCES[region]])}
              onApply={(value) => setDistance(region, page, value)}
              onLeave={() => editor.view.focus()}
            />
          ))}
        </div>
      </RibbonGroup>
      <RibbonGroup label={t.close}>
        <button
          type="button"
          className="ribbon-button ribbon-large"
          title={t.closeHint}
          onMouseDown={(e) => e.preventDefault()}
          onClick={leaveRegion}
        >
          <LayoutIcon shape="close" />
          {t.close}
        </button>
      </RibbonGroup>
    </>
  );
}

import type { Editor } from "@tiptap/react";
import type { PageSetup } from "../../ipc/types";
import { REGIONS } from "../../shared/document/headers";
import {
  isLandscape,
  type Paper,
  paperOf,
  PAPERS,
  withOrientation,
  withPaper,
} from "../../shared/document/page";
import { vi } from "../../shared/i18n/vi";
import { useDocumentInfo } from "../../shared/state/documentInfo";
import { changeLayout, enterRegion } from "../../shared/state/region";
import { Popover } from "../../shared/ui/Popover";
import { LayoutIcon } from "./LayoutIcon";
import { toCm } from "../../shared/document/length";
import { SectionGroup } from "./SectionGroup";
import { MarginMenu } from "./MarginMenu";
import { PageNumberButton } from "./PageNumberMenu";
import { RibbonButton, RibbonGroup } from "./RibbonButton";

/** Paper, margins, headers and footers of the section with the cursor. */
export function LayoutTab({ editor }: { editor: Editor }) {
  const page = useDocumentInfo((s) => s.page);
  if (!page) return null;
  const t = vi.layout;
  return (
    <>
      <RibbonGroup label={t.page}>
        <Popover
          label={t.margins}
          className="ribbon-button ribbon-large"
          button={
            <>
              <LayoutIcon shape="margins" />
              {t.margins}
            </>
          }
        >
          {(close) => <MarginMenu page={page} close={close} />}
        </Popover>
        {(["portrait", "landscape"] as const).map((name) => (
          <RibbonButton
            key={name}
            label={t[name]}
            className="ribbon-large"
            active={isLandscape(page) === (name === "landscape")}
            onClick={() =>
              changeLayout((now) => ({ page: withOrientation(now.page, name === "landscape") }))
            }
          >
            <LayoutIcon shape={name} />
            {t[name]}
          </RibbonButton>
        ))}
        <Popover
          label={t.paper}
          className="ribbon-button ribbon-large"
          button={
            <>
              <LayoutIcon shape="paper" />
              {t.paper}
            </>
          }
        >
          {(close) => <PaperMenu page={page} close={close} />}
        </Popover>
      </RibbonGroup>
      <SectionGroup editor={editor} />
      <RibbonGroup label={vi.regions.group}>
        {REGIONS.map((region) => (
          <RibbonButton
            key={region}
            label={vi.regions.names[region]}
            className="ribbon-large"
            onClick={() => enterRegion(region)}
          >
            <LayoutIcon shape={region} />
            {vi.regions.names[region]}
          </RibbonButton>
        ))}
        <PageNumberButton />
      </RibbonGroup>
    </>
  );
}

function PaperMenu({ page, close }: { page: PageSetup; close: () => void }) {
  const t = vi.layout;
  const current = paperOf(page);
  const size = (width: number, height: number) => t.size(toCm(width), toCm(height));
  return (
    <div className="layout-menu">
      {(Object.keys(PAPERS) as Paper[]).map((paper) => (
        <RibbonButton
          key={paper}
          label={t.papers[paper]}
          className="layout-option"
          active={paper === current}
          onClick={() => {
            if (paper !== current) changeLayout((now) => ({ page: withPaper(now.page, paper) }));
            close();
          }}
        >
          <strong>{t.papers[paper]}</strong>
          <span>{size(PAPERS[paper].width, PAPERS[paper].height)}</span>
        </RibbonButton>
      ))}
      {current === null && (
        <RibbonButton label={t.otherPaper} className="layout-option" active onClick={close}>
          <strong>{t.otherPaper}</strong>
          <span>{size(page.width, page.height)}</span>
        </RibbonButton>
      )}
    </div>
  );
}

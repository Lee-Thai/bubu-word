import { useEffect, useRef } from "react";
import type { Section } from "../../../ipc/types";
import type { PageBox } from "../../../shared/document/pageBoxes";
import { ownerOf } from "../../../shared/document/sections";
import { twipsToPx } from "../../../shared/document/units";
import type { RegionPlace } from "../../../shared/state/region";
import { layOutTabs, pageScale, tabCss } from "../tabs/layout";
import { copyOfRegion } from "./copies";
import { numberStyle } from "./numbers";

/** Copying on every key would slow typing in a header down. */
const DELAY = 100;

interface Props {
  sections: Section[];
  boxes: PageBox[];
  /** Left out here, because its editor is in the same place. */
  active: RegionPlace | null;
}

/** The sheets of paper behind the text, each with a copy of its header and footer. */
export function PageFrames({ sections, boxes, active }: Props) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const area = root.current;
    const sources = area?.parentElement?.querySelector(".regions");
    if (!area || !sources) return;
    let timer = 0;
    const copy = () => {
      timer = 0;
      for (const slot of area.querySelectorAll<HTMLElement>(".region-copy")) {
        const { region, pages, owner } = slot.dataset;
        const content = copyOfRegion(region as "header", pages as "default", Number(owner));
        slot.replaceChildren(...(content ? [content] : []));
      }
      const scale = pageScale(area);
      if (scale === 0) return;
      layOutTabs(area.querySelectorAll<HTMLElement>("p:has(.tab)"), scale, (span, look) => {
        for (const [name, value] of Object.entries(tabCss(look))) span.style.setProperty(name, value);
      });
    };
    copy();
    const observer = new MutationObserver(() => (timer ||= window.setTimeout(copy, DELAY)));
    observer.observe(sources, { subtree: true, childList: true, characterData: true, attributes: true });
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [boxes, sections, active]);

  return (
    <div ref={root} className="page-frames" aria-hidden>
      {boxes.map((box, index) => {
        const { page } = sections[box.section];
        const { pages, left } = box;
        const sides = { left: box.textLeft - left, right: box.right - box.textRight };
        return (
          <div
            key={index}
            className="paper"
            style={{
              top: box.top,
              left,
              width: box.right - left,
              height: box.bottom - box.top,
              ...numberStyle(box.number, boxes.length, page),
            }}
          >
            {(["header", "footer"] as const).map(
              (region) =>
                !(active?.region === region && active.index === index) && (
                  <div
                    key={region}
                    className="region-copy"
                    data-region={region}
                    data-pages={pages}
                    data-owner={ownerOf(sections, box.section, region, pages) ?? 0}
                    style={{
                      ...sides,
                      ...(region === "header"
                        ? { top: twipsToPx(page.headerDistance) }
                        : { bottom: twipsToPx(page.footerDistance) }),
                    }}
                  />
                ),
            )}
          </div>
        );
      })}
    </div>
  );
}

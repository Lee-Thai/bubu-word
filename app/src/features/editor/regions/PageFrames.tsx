import { useEffect, useRef } from "react";
import type { PageSetup } from "../../../ipc/types";
import { pagesOf } from "../../../shared/document/page";
import type { PageBox } from "../../../shared/document/pageBoxes";
import { twipsToPx } from "../../../shared/document/units";
import type { RegionPlace } from "../../../shared/state/region";
import { layOutTabs, pageScale, tabCss } from "../tabs/layout";
import { copyOfRegion } from "./copies";
import { numberStyle } from "./numbers";

/** Copying on every key would slow typing in a header down. */
const DELAY = 100;

interface Props {
  page: PageSetup;
  boxes: PageBox[];
  evenAndOdd: boolean;
  /** Left out here, because its editor is in the same place. */
  active: RegionPlace | null;
}

/** The sheets of paper behind the text, each with a copy of its header and footer. */
export function PageFrames({ page, boxes, evenAndOdd, active }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const count = boxes.length;

  useEffect(() => {
    const area = root.current;
    const sources = area?.parentElement?.querySelector(".regions");
    if (!area || !sources) return;
    let timer = 0;
    const copy = () => {
      timer = 0;
      for (const slot of area.querySelectorAll<HTMLElement>(".region-copy")) {
        const { region, pages } = slot.dataset;
        const content = copyOfRegion(region as "header", pages as "default");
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
  }, [count, page, evenAndOdd, active]);

  const sides = {
    left: twipsToPx(page.marginLeft + page.gutter),
    right: twipsToPx(page.marginRight),
  };
  return (
    <div ref={root} className="page-frames" aria-hidden>
      {boxes.map((box, index) => {
        const pages = pagesOf(index, page, evenAndOdd);
        return (
          <div
            key={index}
            className="paper"
            style={{
              top: box.top,
              height: box.bottom - box.top,
              ...numberStyle(index, count, page),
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

import type { Pages, Region } from "../../../ipc/types";

/** A copy of what a header or footer of a section shows, that cannot be edited. */
export function copyOfRegion(region: Region, pages: Pages, owner: number): HTMLElement | null {
  const source = document.querySelector(
    `.region[data-region="${region}"][data-pages="${pages}"][data-owner="${owner}"] .doc-content`,
  );
  if (!source) return null;
  const copy = source.cloneNode(true) as HTMLElement;
  for (const name of ["contenteditable", "role", "aria-label", "aria-multiline"]) {
    copy.removeAttribute(name);
  }
  for (const el of copy.querySelectorAll(".selected, .cropping")) {
    el.classList.remove("selected", "cropping");
  }
  return copy;
}

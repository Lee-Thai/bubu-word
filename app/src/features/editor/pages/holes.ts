import type { Hole } from "./flow";

/** Elements that text flows around, from the top of the text on. `host` has no height. */
export function drawHoles(host: HTMLElement, holes: Hole[]) {
  let y = 0;
  const parts = holes.flatMap(([from, to]) => {
    const [space, hole] = [document.createElement("div"), document.createElement("div")];
    space.style.height = `${from - y}px`;
    hole.style.height = `${to - from}px`;
    hole.className = "page-hole";
    y = to;
    return [space, hole];
  });
  host.replaceChildren(...parts);
}

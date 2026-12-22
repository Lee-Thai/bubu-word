/** Index of the first character from `from` on that is not above `y`, or the length. */
function firstBelow(text: Text, from: number, y: number): number {
  const range = document.createRange();
  for (let i = from; i < text.length; i++) {
    range.setStart(text, i);
    range.setEnd(text, i + 1);
    // Spaces at the end of a line can be without a box.
    const box = range.getClientRects()[0];
    if (box && (box.top + box.bottom) / 2 > y) return i;
  }
  return text.length;
}

function hide(text: Text) {
  if (text.length === 0) return;
  const span = document.createElement("span");
  span.style.visibility = "hidden";
  text.replaceWith(span);
  span.append(text);
}

/**
 * Hides the text that `window` cuts off. Otherwise a PDF still contains it, so that
 * searching and copying would find the lines around the end of a page twice.
 */
export function hideOutside(window: HTMLElement) {
  const { top, bottom } = window.getBoundingClientRect();
  const texts: Text[] = [];
  const walker = document.createTreeWalker(window, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  const range = document.createRange();
  for (const text of texts) {
    range.selectNodeContents(text);
    const box = range.getBoundingClientRect();
    if (box.height === 0 || (box.top >= top && box.bottom <= bottom)) continue;
    const start = firstBelow(text, 0, top);
    const end = firstBelow(text, start, bottom);
    if (end < text.length) hide(text.splitText(end));
    const shown = start > 0 ? text.splitText(start) : text;
    if (shown !== text) hide(text);
  }
}

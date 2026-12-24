import type { DocxShape, ShapeStroke } from "../../../ipc/types";
import { EMU_PER_PX } from "../../../shared/document/images";

const SVG = "http://www.w3.org/2000/svg";

/** Part of the shorter side, as Word draws it at first. */
const CORNER = 1 / 6;
/** Lines are easier to click when more than their own width counts. */
const GRIP = 10;
/** Length and half of the width of an arrow, in widths of its line. */
const ARROW = [3, 1.5];
const DASHES = { solid: [], dot: [1, 1.5], dash: [4, 3], dashDot: [4, 3, 1, 3] };

function svg(name: string, attrs: Record<string, string | number>): SVGElement {
  const el = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, `${value}`);
  return el;
}

const px = (emu: number) => +(emu / EMU_PER_PX).toFixed(3);

type Point = [number, number];

/** The arrow at the end of a line, and where the line has to stop to stay below it. */
function arrow([x, y]: Point, [fromX, fromY]: Point, stroke: ShapeStroke) {
  const length = Math.hypot(x - fromX, y - fromY) || 1;
  const [dx, dy] = [(x - fromX) / length, (y - fromY) / length];
  const width = Math.max(px(stroke.width), 1.5);
  const [long, wide] = ARROW.map((n) => n * width);
  const [baseX, baseY] = [x - dx * long, y - dy * long];
  const corners = [[x, y], [baseX - dy * wide, baseY + dx * wide], [baseX + dy * wide, baseY - dx * wide]];
  const points = corners.map((corner) => corner.map((n) => +n.toFixed(2)).join()).join(" ");
  return { head: svg("polygon", { points, fill: `#${stroke.color}` }), base: [baseX, baseY] as Point };
}

function lineAttrs({ color, width, dash }: ShapeStroke) {
  const thick = px(width);
  return {
    stroke: `#${color}`,
    "stroke-width": thick,
    ...(dash !== "solid" && { "stroke-dasharray": DASHES[dash].map((n) => n * thick).join(" ") }),
  };
}

/** The lines and the background of a shape. */
export function paint({ kind, width, height, fill, stroke }: DocxShape): SVGElement {
  const picture = svg("svg", { "aria-hidden": "true" });
  const [w, h] = [px(Math.abs(width)), px(Math.abs(height))];
  if (kind === "line") {
    if (!stroke) return picture;
    let start: Point = [width < 0 ? w : 0, height < 0 ? h : 0];
    let end: Point = [w - start[0], h - start[1]];
    const ends = [
      stroke.startArrow ? arrow(start, end, stroke) : null,
      stroke.endArrow ? arrow(end, start, stroke) : null,
    ];
    const at = ([x1, y1]: Point, [x2, y2]: Point) => ({ x1, y1, x2, y2 });
    const grip = svg("line", { ...at(start, end), stroke: "transparent", "stroke-width": GRIP });
    start = ends[0]?.base ?? start;
    end = ends[1]?.base ?? end;
    picture.append(grip, svg("line", { ...at(start, end), ...lineAttrs(stroke) }));
    picture.append(...ends.flatMap((e) => (e ? [e.head] : [])));
    return picture;
  }
  const look = { fill: fill ? `#${fill}` : "none", ...(stroke && lineAttrs(stroke)) };
  const r = kind === "roundRect" ? Math.min(w, h) * CORNER : 0;
  picture.append(
    kind === "ellipse"
      ? svg("ellipse", { cx: w / 2, cy: h / 2, rx: w / 2, ry: h / 2, ...look })
      : svg("rect", { width: w, height: h, rx: r, ...look }),
  );
  return picture;
}

/** Room that a round border takes from the text at each side, in CSS pixels: across, down. */
export function roundness({ kind, width, height }: DocxShape): Point {
  const cut = (1 - Math.SQRT1_2) / 2;
  if (kind === "ellipse") return [px(width) * cut, px(height) * cut];
  const corner = kind === "roundRect" ? px(Math.min(width, height)) * CORNER * 2 * cut : 0;
  return [corner, corner];
}

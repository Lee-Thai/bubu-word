const CM = 96 / 2.54;

/** The whole centimeters on a ruler of this length, counted both ways from `zero`. */
export function ticks(zero: number, length: number, zoom: number): { n: number; at: number }[] {
  const unit = CM * zoom;
  const marks = [];
  for (let n = 0 - Math.floor(zero / unit); zero + n * unit <= length; n++) {
    marks.push({ n, at: zero + n * unit });
  }
  return marks;
}

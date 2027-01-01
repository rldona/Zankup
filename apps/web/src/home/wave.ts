/**
 * The brand's stride as a week: an arch per day, up on the first, down on the next, in a box of 1400 by
 * 420 (docs/brand). The path runs from the start of day `from` to the end of day `to - 1`; two paths that
 * share a day's edge meet in the middle of its leg.
 */
export function dayArches(from: number, to: number): string {
  const [top, bottom, middle, foot] = [132, 288, 210, 296];
  let d = from === 0 ? `M0 ${foot} V${top}` : `M${from * 200} ${middle} V${from % 2 ? bottom : top}`;
  for (let day = from; day < to; day++) {
    const up = day % 2 === 0;
    d += ` A100 100 0 0 ${up ? 1 : 0} ${(day + 1) * 200} ${up ? top : bottom}`;
    d += day < to - 1 ? ` V${up ? bottom : top}` : ` V${to === 7 ? foot : middle}`;
  }
  return d;
}

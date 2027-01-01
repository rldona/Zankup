/** The drawings of the empty and failed screens, all of them decoration. */
import '../signin/access.css';

import { Stride } from '../signin/Stride';

const ARCH = 'M50 280V90A60 60 0 0 1 170 90V210A60 60 0 0 0 290 210V90A60 60 0 0 1 410 90V280';
const FALLEN = 'M30 280V90A60 60 0 0 1 150 90V210A60 60 0 0 0 270 210V90A60 60 0 0 1 390 90V280';

/** The stride still to be walked. */
export const Ahead = () => <Stride arches={5} done={0} />;

/** The stride cut in two, its second half fallen: something broke. */
export const Broken = () => (
  <svg className="stride" viewBox="28 8 872 352" aria-hidden="true">
    <path className="done" d={ARCH} />
    <path d={FALLEN} transform="translate(468 50) rotate(7 60 150)" />
  </svg>
);

/** A fitness line yet to be drawn. */
export const Curve = () => (
  <svg className="dotted" viewBox="0 0 1000 260" aria-hidden="true">
    <path d="M10 220C150 215 190 150 320 160S520 90 640 100 850 40 990 30" />
  </svg>
);

/** A route yet to be repeated. */
export const Loop = () => (
  <svg className="dotted" viewBox="160 40 690 340" aria-hidden="true">
    <path d="M180 210C200 60 420 40 560 80S860 120 820 260 560 390 400 350 160 330 180 210Z" />
  </svg>
);

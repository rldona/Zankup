/** The brand's stride, one stroke: five arches for signing in, three for the steps of the Welcome. */
const PATHS = {
  5: 'M50 280V90A60 60 0 0 1 170 90V210A60 60 0 0 0 290 210V90A60 60 0 0 1 410 90V210A60 60 0 0 0 530 210V90A60 60 0 0 1 650 90V280',
  3: 'M50 280V90A60 60 0 0 1 170 90V210A60 60 0 0 0 290 210V90A60 60 0 0 1 410 90V280',
} as const;

/** Drawn as far as `done` (from 0 to 1), the rest of it faint. */
export function Stride({ arches, done = 1 }: { arches: keyof typeof PATHS; done?: number }) {
  return (
    <svg className="stride" viewBox={`28 8 ${arches === 5 ? 644 : 404} 284`} aria-hidden="true">
      <path d={PATHS[arches]} />
      <path className="done" d={PATHS[arches]} pathLength={100} strokeDasharray={`${done * 100} 200`} />
    </svg>
  );
}

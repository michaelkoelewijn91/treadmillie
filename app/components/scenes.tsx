// Decorative night-sky backdrops. All aria-hidden: they carry no information.

const STARS: [number, number, number][] = [
  [420, 40, 2],
  [560, 96, 1.4],
  [700, 30, 2.2],
  [820, 112, 1.3],
  [930, 54, 1.8],
  [1040, 136, 1.4],
  [640, 160, 1.2],
  [1290, 180, 1.6],
  [480, 190, 1.2],
  [760, 206, 1.3],
  [1110, 30, 1.2],
  [880, 170, 1],
  [600, 20, 1],
  [1320, 90, 1.2],
];

const Stars = ({ list = STARS, opacity = 1 }: { list?: [number, number, number][]; opacity?: number }) => (
  <g fill="#fff" opacity={opacity}>
    {list.map(([cx, cy, r]) => (
      <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />
    ))}
  </g>
);

const Moon = ({ cx, cy, r, bg }: { cx: number; cy: number; r: number; bg: string }) => (
  <>
    <circle cx={cx} cy={cy} r={r} fill="var(--color-moon)" />
    <circle cx={cx + r * 0.42} cy={cy - r * 0.28} r={r * 0.88} fill={bg} />
  </>
);

const SVG = "pointer-events-none absolute inset-0 size-full";

/** Sky behind the run screen's route profile. */
export function RunSky() {
  return (
    <svg aria-hidden="true" viewBox="0 0 1360 420" preserveAspectRatio="xMidYMid slice" className={SVG}>
      <Stars />
      <Stars
        list={[
          [510, 60, 1],
          [990, 96, 1],
          [1220, 150, 1],
          [680, 130, 1],
        ]}
        opacity={0.45}
      />
      <Moon cx={1200} cy={84} r={40} bg="var(--color-deep)" />
      <path
        d="M0 250 L120 196 L230 236 L380 166 L520 226 L640 178 L800 236 L960 186 L1100 226 L1240 176 L1360 216 L1360 420 L0 420 Z"
        fill="var(--color-hill)"
      />
    </svg>
  );
}

/** Mountains, moon and a dotted trail up to a lime marker, behind the setup hero. */
export function SetupScene() {
  return (
    <svg aria-hidden="true" viewBox="0 0 600 850" preserveAspectRatio="xMidYMax slice" className={SVG}>
      <Stars
        list={[
          [420, 60, 2],
          [520, 160, 1.6],
          [340, 250, 1.8],
          [80, 420, 1.5],
          [470, 380, 2],
          [200, 500, 1.4],
          [560, 520, 1.6],
          [300, 440, 1.4],
        ]}
      />
      <Moon cx={480} cy={410} r={50} bg="var(--color-hero)" />
      <path
        d="M0 640 L110 560 L200 600 L320 480 L420 570 L510 520 L600 560 L600 850 L0 850 Z"
        fill="var(--color-raised)"
      />
      <path d="M0 720 L130 650 L240 690 L360 620 L470 680 L600 640 L600 850 L0 850 Z" fill="var(--color-track)" />
      <path
        d="M40 840 C140 790 230 720 320 480"
        fill="none"
        stroke="var(--color-lime)"
        strokeWidth="5"
        strokeDasharray="3 12"
        strokeLinecap="round"
      />
      <circle cx="320" cy="480" r="10" fill="var(--color-lime)" />
    </svg>
  );
}

/** Sunrise over the hills: the finished screen. */
export function SunriseScene() {
  return (
    <svg aria-hidden="true" viewBox="0 0 1360 420" preserveAspectRatio="xMidYMax slice" className={SVG}>
      <rect x="0" y="0" width="1360" height="160" fill="var(--color-hero)" />
      <rect x="0" y="160" width="1360" height="90" fill="#4a2f6e" />
      <rect x="0" y="250" width="1360" height="170" fill="#7a3e6e" />
      <Stars
        list={[
          [300, 40, 2],
          [520, 80, 1.6],
          [760, 30, 2],
          [1180, 60, 1.6],
        ]}
      />
      <circle cx="1000" cy="330" r="110" fill="var(--color-flame)" />
      <circle cx="1000" cy="330" r="80" fill="var(--color-sunrise)" />
      <path
        d="M0 330 L140 270 L260 310 L400 240 L540 300 L680 260 L820 320 L960 280 L1100 310 L1240 260 L1360 290 L1360 420 L0 420 Z"
        fill="var(--color-raised)"
      />
      <path
        d="M0 370 L180 330 L340 360 L520 320 L700 365 L900 335 L1080 370 L1260 340 L1360 360 L1360 420 L0 420 Z"
        fill="var(--color-night)"
      />
    </svg>
  );
}

/** Still night, with a flag planted where you stopped. */
export function StoppedScene() {
  return (
    <svg aria-hidden="true" viewBox="0 0 1360 420" preserveAspectRatio="xMidYMax slice" className={SVG}>
      <Stars
        list={[
          [760, 40, 2],
          [860, 110, 1.4],
          [960, 50, 1.8],
          [1060, 150, 1.3],
          [1300, 60, 1.6],
          [700, 170, 1.2],
          [1240, 200, 1.4],
          [820, 220, 1],
        ]}
      />
      <Moon cx={1120} cy={110} r={46} bg="var(--color-deep)" />
      <path
        d="M0 300 L140 240 L260 290 L400 210 L540 280 L680 230 L820 300 L960 250 L1100 290 L1240 230 L1360 270 L1360 420 L0 420 Z"
        fill="var(--color-hill)"
      />
      <path
        d="M0 360 L180 320 L340 350 L520 310 L700 355 L900 325 L1080 360 L1260 330 L1360 350 L1360 420 L0 420 Z"
        fill="var(--color-night)"
      />
      <rect x="958" y="276" width="4" height="40" rx="2" fill="var(--color-lime)" />
      <path d="M962 276 L990 284 L962 292 Z" fill="var(--color-lime)" />
    </svg>
  );
}

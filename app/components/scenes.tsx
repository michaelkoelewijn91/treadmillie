// Decorative sky backdrops (mostly night). All aria-hidden: they carry no information.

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

const Stars = ({
  list = STARS,
  opacity = 1,
  twinkle = false,
}: {
  list?: [number, number, number][];
  opacity?: number;
  /** a slow twinkle, for the setup hero only: it repaints its SVG while it runs */
  twinkle?: boolean;
}) => (
  <g fill="#fff" opacity={opacity} className={twinkle ? "twinkle" : undefined}>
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

/** A sun with a soft glow, shown instead of the moon while it's light. */
const Sun = ({ cx, cy, r }: { cx: number; cy: number; r: number }) => (
  <g className="sky-lit">
    <circle cx={cx} cy={cy} r={r * 2.2} fill="var(--color-moon)" opacity="0.12" />
    <circle cx={cx} cy={cy} r={r * 1.5} fill="var(--color-moon)" opacity="0.18" />
    <circle cx={cx} cy={cy} r={r} fill="var(--color-moon)" />
  </g>
);

const SVG = "pointer-events-none absolute inset-0 size-full";

/** Sky behind the run screen's route profile. */
export function RunSky() {
  return (
    <svg aria-hidden="true" viewBox="0 0 1360 420" preserveAspectRatio="xMidYMid slice" className={SVG}>
      <g className="sky-night">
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
      </g>
      <Sun cx={1200} cy={84} r={40} />
      <path
        d="M0 250 L120 196 L230 236 L380 166 L520 226 L640 178 L800 236 L960 186 L1100 226 L1240 176 L1360 216 L1360 420 L0 420 Z"
        fill="var(--color-hill)"
      />
    </svg>
  );
}

const SETUP_FAR = "M0 640 L110 560 L200 600 L320 480 L420 570 L510 520 L600 560 L600 850 L0 850 Z";
const SETUP_NEAR = "M0 720 L130 650 L240 690 L360 620 L470 680 L600 640 L600 850 L0 850 Z";

/** The dotted trail up to the lime marker on the far peak. */
const SetupTrail = () => (
  <>
    <path
      d="M40 840 C140 790 230 720 320 480"
      fill="none"
      stroke="var(--color-lime)"
      strokeWidth="5"
      strokeDasharray="3 12"
      strokeLinecap="round"
      className="march"
    />
    <circle cx="320" cy="480" r="10" fill="var(--color-lime)" className="ping" />
    <circle cx="320" cy="480" r="10" fill="var(--color-lime)" />
  </>
);

const Cloud = ({ x, y, s = 1, opacity = 0.9 }: { x: number; y: number; s?: number; opacity?: number }) => (
  <g fill="#fff" opacity={opacity} transform={`translate(${x} ${y}) scale(${s})`}>
    <rect x="-60" y="-14" width="120" height="28" rx="14" />
    <circle cx="-18" cy="-16" r="22" />
    <circle cx="18" cy="-22" r="28" />
  </g>
);

/**
 * Mountains and a dotted trail up to a lime marker, behind the setup hero.
 * Night has a moon and stars, morning a sunrise, day a blue sky with a sun;
 * all three are rendered and CSS shows the one for <html data-sky>.
 */
export function SetupScene() {
  return (
    <>
      <svg aria-hidden="true" viewBox="0 0 600 850" preserveAspectRatio="xMidYMax slice" className={`${SVG} sky-day`}>
        <defs>
          <linearGradient id="setup-day-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2453b3" />
            <stop offset="0.45" stopColor="#3d7ad6" />
            <stop offset="0.8" stopColor="#8cc4f0" />
          </linearGradient>
          <radialGradient id="setup-day-glow">
            <stop offset="0" stopColor="#fff6cf" stopOpacity="0.7" />
            <stop offset="1" stopColor="#fff6cf" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="600" height="850" fill="url(#setup-day-sky)" />
        <g className="breathe">
          <circle cx="480" cy="330" r="130" fill="url(#setup-day-glow)" />
        </g>
        <circle cx="480" cy="330" r="50" fill="var(--color-moon)" />
        <g className="drift">
          <Cloud x={420} y={556} s={0.9} />
          <Cloud x={110} y={470} s={0.7} opacity={0.6} />
        </g>
        <g className="drift-slow">
          <Cloud x={560} y={250} s={0.6} opacity={0.75} />
        </g>
        <path d={SETUP_FAR} fill="#4a6cc4" />
        <path d="M320 480 L282 524 L300 516 L318 532 L338 514 L360 522 Z" fill="#eef4ff" />
        <path d="M510 520 L482 545 L498 541 L512 552 L526 540 L540 546 Z" fill="#eef4ff" />
        <path d={SETUP_NEAR} fill="#2f3f94" />
        <SetupTrail />
      </svg>
      <svg
        aria-hidden="true"
        viewBox="0 0 600 850"
        preserveAspectRatio="xMidYMax slice"
        className={`${SVG} sky-morning`}
      >
        <defs>
          <linearGradient id="setup-dawn-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--color-hero)" />
            <stop offset="0.35" stopColor="#3a2a6e" />
            <stop offset="0.55" stopColor="#8a4278" />
            <stop offset="0.72" stopColor="var(--color-sunrise)" />
          </linearGradient>
        </defs>
        <rect width="600" height="850" fill="url(#setup-dawn-sky)" />
        <Stars
          twinkle
          list={[
            [420, 60, 1.8],
            [520, 160, 1.4],
            [340, 250, 1.5],
            [560, 300, 1.2],
          ]}
          opacity={0.55}
        />
        <g className="breathe">
          <circle cx="470" cy="560" r="96" fill="var(--color-flame)" opacity="0.35" />
        </g>
        <circle cx="470" cy="560" r="64" fill="var(--color-moon)" />
        <path d={SETUP_FAR} fill="#4a2f6e" />
        <path d={SETUP_NEAR} fill="var(--color-dusk)" />
        <SetupTrail />
      </svg>
      <svg aria-hidden="true" viewBox="0 0 600 850" preserveAspectRatio="xMidYMax slice" className={`${SVG} sky-night`}>
        <Stars
          twinkle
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
        <path d={SETUP_FAR} fill="var(--color-raised)" />
        <path d={SETUP_NEAR} fill="var(--color-track)" />
        <SetupTrail />
      </svg>
    </>
  );
}

/** Sunrise over the hills: the finished screen. */
export function SunriseScene() {
  return (
    <svg aria-hidden="true" viewBox="0 0 1360 420" preserveAspectRatio="xMidYMax slice" className={SVG}>
      <rect x="0" y="0" width="1360" height="160" fill="var(--color-hero)" />
      <rect x="0" y="160" width="1360" height="90" fill="#4a2f6e" />
      <rect x="0" y="250" width="1360" height="170" fill="#7a3e6e" />
      <g className="sky-day">
        <rect x="0" y="160" width="1360" height="90" fill="#2f63bf" />
        <rect x="0" y="250" width="1360" height="170" fill="#5d93dc" />
      </g>
      <g className="sky-night">
        <Stars
          list={[
            [300, 40, 2],
            [520, 80, 1.6],
            [760, 30, 2],
            [1180, 60, 1.6],
          ]}
        />
      </g>
      <g className="sunrise">
        <circle cx="1000" cy="330" r="110" fill="var(--color-flame)" />
        <circle cx="1000" cy="330" r="80" fill="var(--color-sunrise)" />
      </g>
      <path
        d="M0 330 L140 270 L260 310 L400 240 L540 300 L680 260 L820 320 L960 280 L1100 310 L1240 260 L1360 290 L1360 420 L0 420 Z"
        fill="var(--color-raised)"
      />
      <path
        d="M0 370 L180 330 L340 360 L520 320 L700 365 L900 335 L1080 370 L1260 340 L1360 360 L1360 420 L0 420 Z"
        fill="var(--color-night)"
      />
      {/* the light comes up with the sun */}
      <rect width="1360" height="420" fill="var(--color-night)" opacity="0" className="sky-warm" />
    </svg>
  );
}

/** The sky as it is now, with a flag planted where you stopped. */
export function StoppedScene() {
  return (
    <svg aria-hidden="true" viewBox="0 0 1360 420" preserveAspectRatio="xMidYMax slice" className={SVG}>
      <g className="sky-night">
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
      </g>
      <Sun cx={1120} cy={110} r={46} />
      <path
        d="M0 300 L140 240 L260 290 L400 210 L540 280 L680 230 L820 300 L960 250 L1100 290 L1240 230 L1360 270 L1360 420 L0 420 Z"
        fill="var(--color-hill)"
      />
      <path
        d="M0 360 L180 320 L340 350 L520 310 L700 355 L900 325 L1080 360 L1260 330 L1360 350 L1360 420 L0 420 Z"
        fill="var(--color-night)"
      />
      <g className="plant">
        <rect x="958" y="276" width="4" height="40" rx="2" fill="var(--color-lime)" />
        <path d="M962 276 L990 284 L962 292 Z" fill="var(--color-lime)" />
      </g>
    </svg>
  );
}

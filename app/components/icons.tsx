import type { ReactNode, SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Stroke({ size = 16, children, strokeWidth = 2.2, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 34 34" aria-hidden="true">
      <circle cx="17" cy="17" r="17" fill="var(--color-lime)" />
      <path d="M5 25 L13 14 L18 20 L22 16 L29 25 Z" fill="var(--color-night)" />
    </svg>
  );
}

export const TreadmillIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M3 18h18" />
    <path d="M5 18 19 8" />
    <path d="M17 4v4h4" />
  </Stroke>
);

export const WatchIcon = (p: IconProps) => (
  <Stroke {...p}>
    <rect x="6" y="6" width="12" height="12" rx="3" />
    <path d="M9 6V2h6v4M9 18v4h6v-4" />
  </Stroke>
);

export const GaugeIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M12 14l4-4" />
    <path d="M3.3 19a10 10 0 1 1 17.4 0" />
  </Stroke>
);

export const HeartIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z" />
  </Stroke>
);

export const DistanceIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M4 20 L10 4 L14 14 L20 8" />
  </Stroke>
);

export const FlagIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M5 21V4" />
    <path d="M5 4h12l-2 4 2 4H5" />
  </Stroke>
);

export const CheckIcon = (p: IconProps) => (
  <Stroke strokeWidth={3} {...p}>
    <path d="M20 6 9 17l-5-5" />
  </Stroke>
);

export const WarningIcon = (p: IconProps) => (
  <Stroke strokeWidth={2.4} {...p}>
    <path d="M12 9v4M12 17h.01" />
    <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
  </Stroke>
);

export const ArrowRightIcon = (p: IconProps) => (
  <Stroke strokeWidth={2.4} {...p}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Stroke>
);

export const UploadIcon = (p: IconProps) => (
  <Stroke strokeWidth={2.4} {...p}>
    <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
    <path d="M16 6l-4-4-4 4" />
    <path d="M12 2v13" />
  </Stroke>
);

export function PauseIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden="true">
      <rect x="2" y="1" width="3.5" height="12" rx="1.2" fill="currentColor" />
      <rect x="8.5" y="1" width="3.5" height="12" rx="1.2" fill="currentColor" />
    </svg>
  );
}

export function PlayIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4 2 L13 8 L4 14 Z" fill="currentColor" />
    </svg>
  );
}

export const DownloadIcon = (p: IconProps) => (
  <Stroke strokeWidth={2.4} {...p}>
    <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
    <path d="M8 10l4 4 4-4" />
    <path d="M12 2v12" />
  </Stroke>
);

export const ArrowLeftIcon = (p: IconProps) => (
  <Stroke strokeWidth={2.4} {...p}>
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </Stroke>
);

export const LocateIcon = (p: IconProps) => (
  <Stroke {...p}>
    <circle cx="12" cy="12" r="7" />
    <circle cx="12" cy="12" r="2.5" fill="currentColor" />
    <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
  </Stroke>
);

export const ShuffleIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M3 7h4c4 0 6 10 10 10h4M17 13l4 4-4 4" />
    <path d="M3 17h4c1.6 0 2.8-1.6 3.8-3.5M13.2 9.5C14.2 7.6 15.4 7 17 7h4M17 3l4 4-4 4" />
  </Stroke>
);

export const RouteIcon = (p: IconProps) => (
  <Stroke {...p}>
    <circle cx="6" cy="19" r="2.5" />
    <circle cx="18" cy="5" r="2.5" />
    <path d="M8.5 19H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h7.5" />
  </Stroke>
);

export const StarIcon = ({ filled = false, ...p }: IconProps & { filled?: boolean }) => (
  <Stroke {...p}>
    <path
      d="M12 3.2l2.7 5.5 6 .9-4.35 4.25 1.03 6L12 17l-5.38 2.85 1.03-6L3.3 9.6l6-.9z"
      fill={filled ? "currentColor" : "none"}
    />
  </Stroke>
);

export const PencilIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
    <path d="M13.5 6.5l4 4" />
  </Stroke>
);

export const TrashIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M4 7h16M10 11v6M14 11v6" />
    <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
  </Stroke>
);

export const CloseIcon = (p: IconProps) => (
  <Stroke strokeWidth={2.4} {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Stroke>
);

export const LibraryIcon = (p: IconProps) => (
  <Stroke {...p}>
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <path d="M3 15l4.5-5 4 4 2.5-2.5L21 17" />
  </Stroke>
);

export const MountainIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M2.5 20 9.5 8l4 6.5 2.5-3.5 5.5 9z" />
    <path d="M8 10.5l1.5 1.5 1.5-1.5" />
  </Stroke>
);

export const LockIcon = (p: IconProps) => (
  <Stroke {...p}>
    <rect x="5" y="11" width="14" height="10" rx="2.5" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </Stroke>
);

export const BoltIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="M13 2.5 4.5 14H12l-1 7.5L19.5 10H12z" />
  </Stroke>
);

export const SoundIcon = ({ on = true, ...p }: IconProps & { on?: boolean }) => (
  <Stroke {...p}>
    <path d="M4 9v6h4l5 4V5L8 9H4z" />
    {on ? (
      <>
        <path d="M16.5 8.5a5 5 0 0 1 0 7" />
        <path d="M19.5 5.5a9 9 0 0 1 0 13" />
      </>
    ) : (
      <path d="m17 9 5 6M22 9l-5 6" />
    )}
  </Stroke>
);

export const VideoIcon = (p: IconProps) => (
  <Stroke {...p}>
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="m10 9 5 3-5 3z" />
  </Stroke>
);

export const ChevronDownIcon = (p: IconProps) => (
  <Stroke {...p}>
    <path d="m6 9 6 6 6-6" />
  </Stroke>
);

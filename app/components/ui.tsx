import type { ReactNode } from "react";

const PILL =
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-full font-bold transition-colors " +
  "disabled:cursor-not-allowed disabled:opacity-45";

export const btn = {
  primary: `${PILL} bg-lime text-night enabled:hover:bg-lime-hi`,
  secondary: `${PILL} bg-panel text-white enabled:hover:bg-raised`,
  outline: `${PILL} border-2 border-track text-white enabled:hover:border-peri`,
  strava: `${PILL} bg-[#fc4c02] text-night`,
};

/** A dark chip with a bold number: "52.23 km". */
export function Chip({ children, className = "bg-night" }: { children: ReactNode; className?: string }) {
  return <span className={`rounded-2xl px-3.5 py-2.5 text-sm text-mist ${className}`}>{children}</span>;
}

export const Strong = ({ children }: { children: ReactNode }) => (
  <strong className="font-bold text-white">{children}</strong>
);

export function Dot({ on, className = "" }: { on: boolean; className?: string }) {
  return <span className={`inline-block size-2 rounded-full ${on ? "bg-lime" : "bg-track"} ${className}`} />;
}

/** A button-looking label wrapping a hidden file input. */
export function FileButton({
  children,
  className,
  accept,
  onFile,
}: {
  children: ReactNode;
  className: string;
  accept: string;
  onFile: (file: File) => void;
}) {
  return (
    <label className={`${className} focus-within:outline-3 focus-within:outline-lime`}>
      {children}
      <input
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(file);
          e.target.value = "";
        }}
      />
    </label>
  );
}

/** One big number with a label: the run and summary stat cards. */
export function Stat({
  label,
  icon,
  value,
  unit,
  valueClass = "",
  size = "lg",
  variant = "panel",
  children,
}: {
  label: string;
  icon?: ReactNode;
  value: ReactNode;
  unit?: string;
  valueClass?: string;
  size?: "lg" | "md";
  /** "overlay": smaller and see-through, for laying over the full-screen run map */
  variant?: "panel" | "overlay";
  children?: ReactNode;
}) {
  const overlay = variant === "overlay";
  return (
    <section
      className={
        overlay
          ? "flex min-w-0 flex-col gap-0.5 rounded-[20px] bg-night/80 px-4 py-3 backdrop-blur-md"
          : "flex flex-col gap-1 rounded-[26px] bg-panel px-5.5 py-5"
      }
    >
      <p className={`m-0 flex items-center gap-2 font-medium text-mist ${overlay ? "text-[13px]" : "text-[15px]"}`}>
        {icon}
        {label}
      </p>
      <p
        className={`m-0 font-extrabold tracking-[-0.03em] ${
          overlay ? "text-[32px] leading-[1.1]" : size === "lg" ? "text-[46px] leading-[1.05]" : "text-[40px] leading-[1.1]"
        } ${valueClass}`}
      >
        {value}
        {unit && (
          <span className={`ml-1.5 font-medium tracking-normal text-mist ${overlay ? "text-sm" : "text-lg"}`}>{unit}</span>
        )}
      </p>
      {children && <div className={`mt-auto pt-1 text-haze ${overlay ? "text-xs" : "text-sm"}`}>{children}</div>}
    </section>
  );
}

import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonColor = "teal" | "sun" | "grape" | "grass" | "coral" | "white" | "bubblegum";

const COLORS: Record<ButtonColor, string> = {
  teal: "bg-teal",
  sun: "bg-sun",
  grass: "bg-grass",
  white: "bg-white",
  bubblegum: "bg-bubblegum",
  grape: "bg-grape text-white text-shadow-[1px_1px_0_var(--color-ink)]",
  coral: "bg-coral text-white text-shadow-[1px_1px_0_var(--color-ink)]",
};

const BASE =
  "inline-block cursor-pointer rounded-2xl border-3 border-ink px-4 py-[9px] text-base font-semibold text-ink shadow-pop-md " +
  "transition-[translate,rotate,box-shadow] duration-80";

// wobble up on hover, squash into the shadow on press
const HOVER =
  "hover:-translate-x-px hover:-translate-y-0.5 hover:-rotate-1 hover:shadow-pop-hover " +
  "active:translate-x-[3px] active:translate-y-[3px] active:rotate-0 active:shadow-pop-pressed";
const HOVER_ENABLED = HOVER.replace(/(hover|active):/g, "enabled:$1:");

export function buttonClass(color: ButtonColor = "teal", { label = false } = {}) {
  return [BASE, COLORS[color], label ? HOVER : HOVER_ENABLED, "disabled:cursor-default disabled:opacity-45 disabled:shadow-pop-sm"].join(" ");
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  color?: ButtonColor;
  children: ReactNode;
}

export function Button({ color = "teal", className = "", type = "button", ...props }: ButtonProps) {
  return <button type={type} className={`${buttonClass(color)} ${className}`} {...props} />;
}

/** A button-looking label wrapping a hidden file input. */
export function FileButton({
  children,
  accept,
  onFile,
}: {
  children: ReactNode;
  accept: string;
  onFile: (file: File) => void;
}) {
  return (
    <label className={buttonClass("grape", { label: true })}>
      {children}
      <input
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(file);
          e.target.value = "";
        }}
      />
    </label>
  );
}

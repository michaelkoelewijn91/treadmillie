import type { ReactNode } from "react";

export function Bubble({ children, className = "bg-white" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`relative my-2 rounded-[18px] border-3 border-ink px-3.5 py-2 text-[15px] shadow-pop ${className}`}>
      {children}
    </div>
  );
}

export function LogPanel({ text }: { text: string }) {
  return (
    <details className="mt-[22px] text-sm">
      <summary className="cursor-pointer font-semibold">Log</summary>
      <pre className="my-3 max-h-40 overflow-x-auto rounded-[14px] border-3 border-ink bg-white p-2.5 text-xs shadow-pop">
        {text}
      </pre>
    </details>
  );
}

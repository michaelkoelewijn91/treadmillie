export function LogPanel({ text }: { text: string }) {
  return (
    <details className="text-sm text-mist">
      <summary className="cursor-pointer font-semibold">Bluetooth log</summary>
      <pre className="my-3 max-h-40 overflow-auto rounded-2xl bg-panel p-3 text-xs text-haze">
        {text || "Nothing yet."}
      </pre>
    </details>
  );
}

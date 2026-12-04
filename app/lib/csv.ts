export type CsvRow = Record<string, string | number | boolean | undefined>;

export function toCsv(rows: CsvRow[]): string {
  const cols = ["time", ...new Set(rows.flatMap((r) => Object.keys(r)).filter((k) => k !== "time"))];
  return [cols.join(","), ...rows.map((r) => cols.map((c) => r[c] ?? "").join(","))].join("\n");
}

export function downloadCsv(rows: CsvRow[]): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv" }));
  a.download = "treadmill-" + new Date().toISOString().slice(0, 19).replace(/:/g, "-") + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const NO_BLUETOOTH_MSG = "Web Bluetooth not supported here. Use Chrome or Edge (not on iPhone).";

/** navigator.bluetooth, or null on the server / unsupported browsers. Only call from event handlers. */
export function getBluetooth(): Bluetooth | null {
  if (typeof navigator === "undefined") return null;
  return navigator.bluetooth ?? null;
}

export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

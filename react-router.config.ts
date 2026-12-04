import type { Config } from "@react-router/dev/config";

export default {
  // SPA mode: Web Bluetooth only exists in the browser, so there is no server
  // runtime. `react-router build` still pre-renders index.html (without
  // touching navigator.bluetooth) and outputs a static site in build/client.
  ssr: false,
} satisfies Config;

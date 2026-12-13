import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    // The code converts times to Europe/Berlin itself; running in UTC makes sure it does.
    env: { TZ: "UTC" },
    coverage: {
      provider: "v8",
      // scripts/setup.ts only calls Telegram methods with fixed values; there is nothing to test.
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts"],
      thresholds: { 100: true },
    },
  },
});

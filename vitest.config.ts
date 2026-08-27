import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["lib/**/*.test.ts", "components/**/*.test.ts"],
    coverage: {
      provider: "v8",
      // движки (шаг 57): планка покрытия 90%+
      include: ["lib/srs.ts", "lib/session.ts", "lib/answer.ts", "lib/morph/**"],
      exclude: ["lib/**/*.test.ts"],
      thresholds: {
        lines: 90,
        functions: 90,
        statements: 90,
      },
    },
  },
});

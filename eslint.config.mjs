import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/components/**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@/core/db/server",
              message:
                "UI components must not import server Supabase clients. Keep DB access in src/modules/ or src/core/ and invoke via Server Actions or API routes.",
              allowTypeImports: true,
            },
          ],
          patterns: [
            {
              group: ["@/modules/*/service", "@/modules/*/*-service"],
              message:
                "UI components must not import module service implementations at runtime. Use 'import type' for types or call Server Actions / API routes.",
              allowTypeImports: true,
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;

import javascript from "@eslint/js";
import next from "@next/eslint-plugin-next";
import { defineConfig, globalIgnores } from "eslint/config";
import typescript from "typescript-eslint";

export default defineConfig([
  javascript.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      typescript.configs.recommended,
      next.configs["core-web-vitals"],
    ],
  },
  globalIgnores([".next/**", ".next-production/**", "out/**", "coverage/**", "next-env.d.ts"]),
]);

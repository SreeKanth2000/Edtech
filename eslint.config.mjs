import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{js,jsx,mjs,ts,tsx,mts,cts}"],
    // React Compiler advisories that arrived with eslint-config-next 16. The project
    // doesn't use the compiler, and the 3D scene mutates three.js objects inside
    // useFrame by design (react-three-fiber's model), so these warn instead of fail.
    rules: {
      "react-hooks/immutability": "warn",
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/use-memo": "warn",
      "react-hooks/purity": "warn",
    },
  },
  {
    // CommonJS build scripts (scripts/brand) load modules with require() by design.
    files: ["**/*.cjs"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  globalIgnores(["node_modules/**", ".next/**", ".next-*/**", ".open-next/**", ".wrangler/**", ".data/**", ".claude/**", "out/**", "build/**", "next-env.d.ts"]),
]);

export default eslintConfig;

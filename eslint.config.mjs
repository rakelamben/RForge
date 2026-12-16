import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "design/**",
      "docs/**",
      ".scratch/**",
      ".agents/**",
      "Mikrotik-CHR/**",
      "chr-7.25.3.vdi/**",
      "spike-chr.ts",
    ],
  },
];

export default eslintConfig;

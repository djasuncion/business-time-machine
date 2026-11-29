import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const uiImports = {
  group: ["@/app", "@/app/**", "@/components", "@/components/**", "**/app", "**/app/**", "**/components", "**/components/**", "react", "react-dom", "react/**", "react-dom/**", "next", "next/**"],
  message: "The engine and the model stay free of UI code.",
};
const ioImports = { group: ["node:*", "fs", "fs/**", "crypto", "path", "os", "child_process"], message: "No I/O here. Scripts read files and pass data in." };

const pureGlobals = ["crypto", "performance", "fetch", "process", "globalThis", "window", "self", "localStorage", "setTimeout", "setInterval"].map((name) => ({
  name,
  message: "No clock, randomness or I/O here.",
}));

const pureSyntax = [
  { selector: "ImportExpression", message: "No dynamic imports here." },
  { selector: "MemberExpression[object.name='Math'][property.name='random']", message: "Use the keyed random numbers." },
  { selector: "MemberExpression[object.name='Math'][property.value='random']", message: "Use the keyed random numbers." },
];

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/engine/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [uiImports, ioImports, { group: ["zod", "zod/**"], message: "The engine has no runtime dependencies." }] }],
      "no-restricted-properties": ["error", { object: "Math", property: "random" }, { object: "Date", property: "now" }],
      "no-restricted-globals": ["error", ...pureGlobals, { name: "Date", message: "The engine has no wall clock." }],
      "no-restricted-syntax": ["error", ...pureSyntax],
    },
  },
  {
    files: ["src/model/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [uiImports, ioImports] }],
      "no-restricted-properties": ["error", { object: "Math", property: "random" }, { object: "Date", property: "now" }],
      "no-restricted-globals": ["error", ...pureGlobals],
      "no-restricted-syntax": [
        "error",
        ...pureSyntax,
        { selector: "MemberExpression[object.name='Date'][property.name='now']", message: "The model has no wall clock." },
        { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: "The model has no wall clock." },
        { selector: "CallExpression[callee.name='Date']", message: "The model has no wall clock." },
      ],
    },
  },
  globalIgnores([".next/**", "out/**", ".sites/**", "coverage/**", "next-env.d.ts", "test-results/**", "playwright-report/**"]),
]);

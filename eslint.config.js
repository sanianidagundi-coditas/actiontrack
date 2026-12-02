import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["node_modules/**", "coverage/**"] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2024, sourceType: "module", globals: { ...globals.node } },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    // Draft-only guarantee (spec T2.5): MCP tool calls are only allowed inside src/core/gmail.js.
    files: ["src/**/*.js", "bin/**/*.js"],
    ignores: ["src/core/gmail.js"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.property.name='callTool']",
          message: "Only src/core/gmail.js may call MCP tools (drafts only, never send).",
        },
      ],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@modelcontextprotocol/sdk/*"],
              message: "Use src/core/gmail.js; the raw MCP client must not be used elsewhere.",
            },
          ],
        },
      ],
    },
  },
];

import markdown from "@eslint/markdown";
import json from "@eslint/json";

export default [
  {
    ignores: [
      "**/CHANGELOG.md",
      "**/.scratch/**",
      "**/.worktrees/**",
      "**/eval_results/**",
      "**/node_modules/**",
    ],
  },
  {
    files: ["**/*.md"],
    plugins: { markdown },
    language: "markdown/gfm",
    rules: {
      "markdown/fenced-code-language": "error",
      "markdown/fenced-code-meta": "off", // markdownlint has no equivalent rule; repo fences omit metadata
      "markdown/heading-increment": "error",
      "markdown/no-bare-urls": "error",
      "markdown/no-duplicate-definitions": "error",
      "markdown/no-duplicate-headings": "error",
      "markdown/no-empty-definitions": "error",
      "markdown/no-empty-images": "error",
      "markdown/no-empty-links": "error",
      "markdown/no-html": "off", // matches prior MD033: false
      "markdown/no-invalid-label-refs": "error",
      "markdown/no-missing-atx-heading-space": "error",
      "markdown/no-missing-label-refs": "error",
      "markdown/no-missing-link-fragments": "error",
      "markdown/no-multiple-h1": "error",
      "markdown/no-reference-like-urls": "error",
      "markdown/no-reversed-media-syntax": "error",
      "markdown/no-space-in-emphasis": "error",
      "markdown/no-unused-definitions": "error",
      "markdown/require-alt-text": "error",
      "markdown/table-column-count": "error",
    },
  },
  {
    files: ["**/*.json"],
    plugins: { json },
    language: "json/json",
    rules: { "json/no-duplicate-keys": "error" },
  },
  {
    files: ["**/*.jsonc"],
    plugins: { json },
    language: "json/jsonc",
    rules: { "json/no-duplicate-keys": "error" },
  },
];

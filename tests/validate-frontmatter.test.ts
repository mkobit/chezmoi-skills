import { describe, expect, test } from "bun:test";
import { parseFrontmatter } from "../scripts/skills/validate/frontmatter";

describe("parseFrontmatter", () => {
  test("returns empty data and original content when no frontmatter exists", () => {
    const input = "# Heading\n\nBody paragraph.\n";
    expect(parseFrontmatter(input)).toEqual({
      data: {},
      content: input,
    });
  });

  test("parses valid YAML frontmatter with LF endings and preserves body", () => {
    const input =
      "---\nname: example-skill\ndescription: A short description.\n---\n# Title\n\nBody.\n";
    expect(parseFrontmatter(input)).toEqual({
      data: {
        name: "example-skill",
        description: "A short description.",
      },
      content: "# Title\n\nBody.\n",
    });
  });

  test("parses valid YAML frontmatter with CRLF endings and preserves body", () => {
    const input =
      "---\r\nname: crlf-skill\r\ndescription: Uses CRLF.\r\n---\r\n# Title\r\nBody.\r\n";
    expect(parseFrontmatter(input)).toEqual({
      data: {
        name: "crlf-skill",
        description: "Uses CRLF.",
      },
      content: "# Title\r\nBody.\r\n",
    });
  });

  test("handles empty frontmatter block", () => {
    const input = "---\n---\nBody only.\n";
    expect(parseFrontmatter(input)).toEqual({
      data: {},
      content: "Body only.\n",
    });
  });

  test("ignores --- horizontal rules later in the document", () => {
    const input = "# Title\n\n---\n\nkey: value\n\n---\n\nAfter.\n";
    expect(parseFrontmatter(input)).toEqual({
      data: {},
      content: input,
    });
  });

  test("throws on invalid YAML inside frontmatter", () => {
    const input = "---\nname: [unclosed\n---\nBody.\n";
    expect(() => parseFrontmatter(input)).toThrow();
  });
});

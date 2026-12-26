export interface ParsedFrontmatter {
  data: Record<string, unknown>;
  content: string;
}

const EMPTY_FRONTMATTER_RE = /^---\r?\n---(?:\r?\n|$)/;
const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

/** Parse YAML frontmatter delimited by `---` lines and return `{ data, content }`. */
export const parseFrontmatter = (input: string): ParsedFrontmatter => {
  const emptyMatch = input.match(EMPTY_FRONTMATTER_RE);
  if (emptyMatch) {
    return {
      data: {},
      content: input.slice(emptyMatch[0].length),
    };
  }

  const match = input.match(FRONTMATTER_RE);
  if (!match) {
    return { data: {}, content: input };
  }

  const rawYaml = match[1] ?? "";
  const content = input.slice(match[0].length);
  const parsed = Bun.YAML.parse(rawYaml);
  const data =
    parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};

  return { data, content };
};

interface OpenFence {
  char: "`" | "~";
  length: number;
  line: number;
  info: string;
  body: string[];
}

export interface CodeBlock {
  language: string;
  info: string;
  content: string;
  startLine: number;
}

const FENCE_RE = /^\s*(`{3,}|~{3,})(.*)$/;

const scanFences = (
  content: string,
): { errors: string[]; blocks: CodeBlock[] } => {
  const lines = content.split("\n");
  const errors: string[] = [];
  const blocks: CodeBlock[] = [];

  let inFrontmatter = false;
  let openFence: OpenFence | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] ?? "").replace(/\r$/, "");
    const trimmed = line.trim();

    if (i === 0 && trimmed === "---") {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter) {
      if (trimmed === "---") {
        inFrontmatter = false;
      }
      continue;
    }

    const match = FENCE_RE.exec(line);
    if (!match) {
      if (openFence !== null) {
        openFence.body.push(line);
      }
      continue;
    }

    const marker = match[1]!;
    const char = marker[0] as "`" | "~";
    const length = marker.length;
    const info = (match[2] ?? "").trim();

    // CommonMark forbids backticks in the info string of a backtick fence (inline code span).
    if (char === "`" && info.includes("`")) {
      if (openFence !== null) {
        openFence.body.push(line);
      }
      continue;
    }

    if (openFence === null) {
      openFence = { char, length, line: i + 1, info, body: [] };
      continue;
    }

    if (char === openFence.char && length >= openFence.length) {
      if (info.length === 0) {
        const language = (openFence.info.split(/\s+/)[0] ?? "").toLowerCase();
        blocks.push({
          language,
          info: openFence.info,
          content: openFence.body.join("\n"),
          startLine: openFence.line,
        });
        openFence = null;
      } else {
        errors.push(
          `Line ${i + 1}: Found fence with info string "${info}" while ${openFence.char.repeat(openFence.length)} fence from line ${openFence.line} is still open`,
        );
      }
      continue;
    }

    openFence.body.push(line);
  }

  if (openFence !== null) {
    errors.push(
      `Line ${openFence.line}: Unclosed ${openFence.char.repeat(openFence.length)} code fence`,
    );
  }

  return { errors, blocks };
};

/** Validate that fenced code blocks in markdown content are balanced and properly closed. */
export const checkCodeFences = (content: string): string[] =>
  scanFences(content).errors;

/** Extract closed top-level fenced code blocks from markdown content. */
export const extractCodeBlocks = (content: string): CodeBlock[] =>
  scanFences(content).blocks;

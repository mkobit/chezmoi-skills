interface OpenFence {
  char: "`" | "~";
  length: number;
  line: number;
}

const FENCE_RE = /^\s*(`{3,}|~{3,})(.*)$/;

/** Validate that fenced code blocks in markdown content are balanced and properly closed. */
export const checkCodeFences = (content: string): string[] => {
  const lines = content.split("\n");
  const errors: string[] = [];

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
      continue;
    }

    const marker = match[1]!;
    const char = marker[0] as "`" | "~";
    const length = marker.length;
    const info = (match[2] ?? "").trim();

    // CommonMark forbids backticks in the info string of a backtick fence (inline code span).
    if (char === "`" && info.includes("`")) {
      continue;
    }

    if (openFence === null) {
      openFence = { char, length, line: i + 1 };
      continue;
    }

    if (char === openFence.char && length >= openFence.length) {
      if (info.length === 0) {
        openFence = null;
      } else {
        errors.push(
          `Line ${i + 1}: Found fence with info string "${info}" while ${openFence.char.repeat(openFence.length)} fence from line ${openFence.line} is still open`,
        );
      }
    }
  }

  if (openFence !== null) {
    errors.push(
      `Line ${openFence.line}: Unclosed ${openFence.char.repeat(openFence.length)} code fence`,
    );
  }

  return errors;
};

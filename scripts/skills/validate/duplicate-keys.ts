import { existsSync } from "fs";
import { readFile } from "fs/promises";
import { join } from "path";
import type { ValidationResult } from "./types";

const CONFIG_FILE_PATTERN = /\.(json|jsonc|ya?ml)$/i;

const skipWhitespaceAndComments = (
  content: string,
  startIndex: number,
  startLine: number,
): { index: number; line: number } => {
  let index = startIndex;
  let line = startLine;

  while (index < content.length) {
    const ch = content[index];
    if (ch === "\n") {
      line++;
      index++;
    } else if (ch === " " || ch === "\t" || ch === "\r") {
      index++;
    } else if (ch === "/" && content[index + 1] === "/") {
      index += 2;
      while (index < content.length && content[index] !== "\n") {
        index++;
      }
    } else if (ch === "/" && content[index + 1] === "*") {
      index += 2;
      while (
        index < content.length &&
        !(content[index] === "*" && content[index + 1] === "/")
      ) {
        if (content[index] === "\n") {
          line++;
        }
        index++;
      }
      index += 2;
    } else {
      break;
    }
  }

  return { index, line };
};

export const findJsonDuplicateKeys = (content: string): string[] => {
  try {
    Bun.JSONC.parse(content);
  } catch (error) {
    return [`Invalid JSON/JSONC: ${String(error)}`];
  }

  const errors: string[] = [];
  const containers: Array<Set<string> | null> = [];
  let index = 0;
  let line = 1;

  while (index < content.length) {
    ({ index, line } = skipWhitespaceAndComments(content, index, line));
    if (index >= content.length) {
      break;
    }

    const ch = content[index];
    if (ch === "{") {
      containers.push(new Set<string>());
      index++;
    } else if (ch === "[") {
      containers.push(null);
      index++;
    } else if (ch === "}" || ch === "]") {
      containers.pop();
      index++;
    } else if (ch === '"') {
      const tokenStart = index;
      const tokenLine = line;
      index++;
      while (index < content.length) {
        const inner = content[index];
        if (inner === "\\") {
          index += 2;
          continue;
        }
        if (inner === '"') {
          index++;
          break;
        }
        if (inner === "\n") {
          line++;
        }
        index++;
      }

      const currentContainer = containers[containers.length - 1];
      if (currentContainer) {
        const after = skipWhitespaceAndComments(content, index, line);
        if (content[after.index] === ":") {
          const rawToken = content.slice(tokenStart, index);
          const key = JSON.parse(rawToken) as string;
          if (currentContainer.has(key)) {
            errors.push(`Duplicate key "${key}" at line ${tokenLine}`);
          } else {
            currentContainer.add(key);
          }
        }
      }
    } else {
      index++;
    }
  }

  return errors;
};

const BLOCK_SCALAR_HEADER_RE = /^(?:[|>][+-]?\d*|[|>]\d+[+-]?)$/;
const DOC_MARKER_RE = /^(?:---|\.\.\.)(?:\s|$)/;

const countIndent = (line: string): number => {
  let indent = 0;
  while (indent < line.length && line[indent] === " ") {
    indent++;
  }
  return indent;
};

const stripYamlComment = (text: string): string => {
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inDouble) {
      if (ch === "\\") {
        i++;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }
    if (inSingle) {
      if (ch === "'") {
        if (text[i + 1] === "'") {
          i++;
        } else {
          inSingle = false;
        }
      }
      continue;
    }
    if (ch === '"') {
      inDouble = true;
    } else if (ch === "'") {
      inSingle = true;
    } else if (ch === "#" && (i === 0 || /\s/.test(text[i - 1]!))) {
      return text.slice(0, i);
    }
  }

  return text;
};

const isKeyValueBoundary = (
  text: string,
  colonIndex: number,
  inFlow: boolean,
): boolean => {
  const next = text[colonIndex + 1];
  if (next === undefined || /\s/.test(next)) {
    return true;
  }
  if (inFlow && (next === "," || next === "}" || next === "]")) {
    return true;
  }
  return false;
};

const parseYamlKeyToken = (
  text: string,
  inFlow: boolean,
): { key: string; restIndex: number } | null => {
  if (text.length === 0) {
    return null;
  }

  const first = text[0];
  if (first === '"') {
    let i = 1;
    while (i < text.length) {
      const ch = text[i];
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === '"') {
        const raw = text.slice(0, i + 1);
        let j = i + 1;
        while (j < text.length && (text[j] === " " || text[j] === "\t")) {
          j++;
        }
        if (text[j] === ":" && isKeyValueBoundary(text, j, inFlow)) {
          let key: string;
          try {
            key = JSON.parse(raw) as string;
          } catch {
            key = raw.slice(1, -1);
          }
          return { key, restIndex: j + 1 };
        }
        return null;
      }
      i++;
    }
    return null;
  }

  if (first === "'") {
    let i = 1;
    while (i < text.length) {
      if (text[i] === "'") {
        if (text[i + 1] === "'") {
          i += 2;
          continue;
        }
        const key = text.slice(1, i).replace(/''/g, "'");
        let j = i + 1;
        while (j < text.length && (text[j] === " " || text[j] === "\t")) {
          j++;
        }
        if (text[j] === ":" && isKeyValueBoundary(text, j, inFlow)) {
          return { key, restIndex: j + 1 };
        }
        return null;
      }
      i++;
    }
    return null;
  }

  if (
    first === "{" ||
    first === "[" ||
    first === "}" ||
    first === "]" ||
    first === "," ||
    first === "#" ||
    (first === "-" && (text[1] === undefined || /\s/.test(text[1]))) ||
    (first === "?" && (text[1] === undefined || /\s/.test(text[1])))
  ) {
    return null;
  }

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === ":" && isKeyValueBoundary(text, i, inFlow)) {
      const key = text.slice(0, i).trim();
      if (key.length === 0) {
        return null;
      }
      return { key, restIndex: i + 1 };
    }
    if (inFlow && (ch === "," || ch === "}" || ch === "]")) {
      return null;
    }
  }

  return null;
};

const scanFlowCollection = (
  lines: string[],
  startLineIndex: number,
  startColumn: number,
  errors: string[],
): { endLineIndex: number; endColumn: number } => {
  const containers: Array<Set<string> | null> = [];
  let lineIndex = startLineIndex;
  let col = startColumn;
  let expectingKey = false;

  const currentLine = () => lines[lineIndex] ?? "";

  const skipFlowWhitespaceAndComments = () => {
    while (lineIndex < lines.length) {
      const line = currentLine();
      while (col < line.length) {
        const ch = line[col];
        if (ch === " " || ch === "\t" || ch === "\r") {
          col++;
        } else if (ch === "#") {
          col = line.length;
          break;
        } else {
          return;
        }
      }
      lineIndex++;
      col = 0;
    }
  };

  const skipFlowQuoted = (quote: '"' | "'") => {
    col++;
    while (lineIndex < lines.length) {
      const line = currentLine();
      while (col < line.length) {
        const ch = line[col];
        if (quote === '"' && ch === "\\") {
          col += 2;
          continue;
        }
        if (ch === quote) {
          if (quote === "'" && line[col + 1] === "'") {
            col += 2;
            continue;
          }
          col++;
          return;
        }
        col++;
      }
      lineIndex++;
      col = 0;
    }
  };

  while (lineIndex < lines.length) {
    skipFlowWhitespaceAndComments();
    if (lineIndex >= lines.length) {
      break;
    }
    const line = currentLine();
    const ch = line[col];

    if (ch === "{") {
      containers.push(new Set<string>());
      expectingKey = true;
      col++;
    } else if (ch === "[") {
      containers.push(null);
      expectingKey = false;
      col++;
    } else if (ch === "}" || ch === "]") {
      containers.pop();
      col++;
      if (containers.length === 0) {
        return { endLineIndex: lineIndex, endColumn: col };
      }
      expectingKey = false;
    } else if (ch === ",") {
      col++;
      expectingKey = containers[containers.length - 1] !== null;
    } else if (expectingKey && containers[containers.length - 1] !== null) {
      const activeMap = containers[containers.length - 1]!;
      const token = parseYamlKeyToken(line.slice(col), true);
      if (token) {
        if (activeMap.has(token.key)) {
          errors.push(
            `Map keys must be unique: duplicate key "${token.key}" at line ${lineIndex + 1}`,
          );
        } else {
          activeMap.add(token.key);
        }
        col += token.restIndex;
        expectingKey = false;
      } else if (ch === '"' || ch === "'") {
        skipFlowQuoted(ch);
        expectingKey = false;
      } else {
        col++;
      }
    } else if (ch === '"' || ch === "'") {
      skipFlowQuoted(ch);
    } else {
      col++;
    }
  }

  return { endLineIndex: lineIndex, endColumn: col };
};

const isBlockScalarHeader = (rawRest: string): boolean =>
  BLOCK_SCALAR_HEADER_RE.test(stripYamlComment(rawRest).trim());

const findFirstFlowStart = (rawRest: string): number => {
  const withoutComment = stripYamlComment(rawRest);
  for (let i = 0; i < withoutComment.length; i++) {
    const ch = withoutComment[i];
    if (ch === " " || ch === "\t") {
      continue;
    }
    if (ch === "{" || ch === "[") {
      return i;
    }
    return -1;
  }
  return -1;
};

export const findYamlDuplicateKeys = (content: string): string[] => {
  try {
    Bun.YAML.parse(content);
  } catch (error) {
    return [`Invalid YAML: ${String(error)}`];
  }

  const errors: string[] = [];
  const lines = content.split(/\r?\n/);
  const frames: Array<{ indent: number; keys: Set<string> }> = [];
  let blockScalarIndent: number | null = null;

  const getOrCreateFrame = (indent: number): Set<string> => {
    while (frames.length > 0 && frames[frames.length - 1]!.indent > indent) {
      frames.pop();
    }
    const top = frames[frames.length - 1];
    if (top && top.indent === indent) {
      return top.keys;
    }
    const keys = new Set<string>();
    frames.push({ indent, keys });
    return keys;
  };

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = lines[lineIndex]!;
    const trimmed = line.trim();

    if (blockScalarIndent !== null) {
      if (trimmed.length === 0) {
        continue;
      }
      if (countIndent(line) > blockScalarIndent) {
        continue;
      }
      blockScalarIndent = null;
    }

    if (trimmed.length === 0 || trimmed.startsWith("#")) {
      continue;
    }

    const lineIndent = countIndent(line);
    if (lineIndent === 0 && DOC_MARKER_RE.test(line)) {
      frames.length = 0;
      continue;
    }

    let col = lineIndent;
    let isSequenceItem = false;

    while (
      line[col] === "-" &&
      (line[col + 1] === undefined || /\s/.test(line[col + 1]!))
    ) {
      isSequenceItem = true;
      const dashIndent = col;
      while (
        frames.length > 0 &&
        frames[frames.length - 1]!.indent > dashIndent
      ) {
        frames.pop();
      }
      col++;
      while (col < line.length && line[col] === " ") {
        col++;
      }
    }

    const rest = line.slice(col);
    if (rest.trim().length === 0 || rest.trimStart().startsWith("#")) {
      continue;
    }

    const keyToken = parseYamlKeyToken(rest, false);
    if (keyToken) {
      const scopeKeys = getOrCreateFrame(col);
      if (scopeKeys.has(keyToken.key)) {
        errors.push(
          `Map keys must be unique: duplicate key "${keyToken.key}" at line ${lineIndex + 1}`,
        );
      } else {
        scopeKeys.add(keyToken.key);
      }

      const valueRest = rest.slice(keyToken.restIndex);
      if (isBlockScalarHeader(valueRest)) {
        blockScalarIndent = col;
        continue;
      }

      const flowOffset = findFirstFlowStart(valueRest);
      if (flowOffset !== -1) {
        const flowResult = scanFlowCollection(
          lines,
          lineIndex,
          col + keyToken.restIndex + flowOffset,
          errors,
        );
        lineIndex = flowResult.endLineIndex;
      }
      continue;
    }

    if (isSequenceItem && isBlockScalarHeader(rest)) {
      blockScalarIndent = lineIndent;
      continue;
    }

    const flowOffset = findFirstFlowStart(rest);
    if (flowOffset !== -1) {
      const flowResult = scanFlowCollection(
        lines,
        lineIndex,
        col + flowOffset,
        errors,
      );
      lineIndex = flowResult.endLineIndex;
    }
  }

  return errors;
};

// The formatter ignores these files because Release Please writes them.
const PLUGIN_MANIFESTS = [
  "plugin.json",
  ".claude-plugin/plugin.json",
  ".codex-plugin/plugin.json",
];

export const listConfigFiles = (rootDir: string = "."): string[] => {
  const result = Bun.spawnSync(["bun", "fmt", "--no-script", "--list-files"], {
    cwd: rootDir,
    stdout: "pipe",
    stderr: "pipe",
  });

  if (result.exitCode !== 0) {
    const stderr = result.stderr.toString().trim();
    throw new Error(`bun fmt --list-files failed: ${stderr}`);
  }

  const formatted = result.stdout
    .toString()
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && CONFIG_FILE_PATTERN.test(line));
  const manifests = PLUGIN_MANIFESTS.filter((file) =>
    existsSync(join(rootDir, file)),
  );

  return [...formatted, ...manifests];
};

export const validateDuplicateKeys = async (
  rootDir: string = ".",
): Promise<ValidationResult[]> => {
  try {
    const files = listConfigFiles(rootDir);
    const failures: string[] = [];

    for (const file of files) {
      const content = await readFile(join(rootDir, file), "utf-8");
      const errors = /\.ya?ml$/i.test(file)
        ? findYamlDuplicateKeys(content)
        : findJsonDuplicateKeys(content);

      for (const error of errors) {
        failures.push(`${file}: ${error}`);
      }
    }

    if (failures.length > 0) {
      return [
        {
          valid: false,
          name: `duplicate keys (${files.length} files)`,
          details: failures.join("\n"),
        },
      ];
    }

    return [
      {
        valid: true,
        name: `duplicate keys (${files.length} files)`,
      },
    ];
  } catch (error) {
    return [
      {
        valid: false,
        name: "duplicate keys",
        details: String(error),
      },
    ];
  }
};

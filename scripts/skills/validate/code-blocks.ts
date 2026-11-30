import yaml from "yaml";
import { extractCodeBlocks, type CodeBlock } from "./fences";

const GO_TEMPLATE_RE = /\{\{[\s\S]*?\}\}/;

const formatError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const validateTomlBlock = (block: CodeBlock): string | null => {
  try {
    Bun.TOML.parse(block.content);
    return null;
  } catch (error) {
    // Allow chezmoi config templates (e.g. chezmoi.toml.tmpl) tagged as `toml` for highlighting.
    if (GO_TEMPLATE_RE.test(block.content)) {
      return null;
    }
    return `Line ${block.startLine}: Invalid toml block: ${formatError(error)}`;
  }
};

const validateYamlBlock = (block: CodeBlock): string | null => {
  try {
    yaml.parse(block.content);
    return null;
  } catch (error) {
    return `Line ${block.startLine}: Invalid ${block.language} block: ${formatError(error)}`;
  }
};

const validateShellBlock = (block: CodeBlock): string | null => {
  const shell = block.language === "bash" ? "bash" : "sh";
  const result = Bun.spawnSync([shell, "-n"], {
    stdin: new TextEncoder().encode(block.content),
    stdout: "pipe",
    stderr: "pipe",
  });

  if (result.exitCode === 0) {
    return null;
  }

  const stderr = result.stderr.toString().trim();
  const detail = stderr || `exited with code ${result.exitCode}`;
  return `Line ${block.startLine}: Invalid ${shell} syntax: ${detail}`;
};

/** Run static parse-only checks on fenced code blocks in markdown content. */
export const checkCodeBlocks = (content: string): string[] => {
  const blocks = extractCodeBlocks(content);
  const errors: string[] = [];

  for (const block of blocks) {
    let error: string | null = null;
    if (block.language === "toml") {
      error = validateTomlBlock(block);
    } else if (block.language === "yaml" || block.language === "yml") {
      error = validateYamlBlock(block);
    } else if (block.language === "sh" || block.language === "bash") {
      error = validateShellBlock(block);
    }

    if (error !== null) {
      errors.push(error);
    }
  }

  return errors;
};

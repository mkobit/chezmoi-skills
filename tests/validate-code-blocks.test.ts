import { afterEach, describe, expect, it } from "bun:test";
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { checkCodeBlocks } from "../scripts/skills/validate/code-blocks";
import { extractCodeBlocks } from "../scripts/skills/validate/fences";
import { validateSkillDir } from "../scripts/skills/validate/skills";

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    if (existsSync(directory)) {
      rmSync(directory, { recursive: true, force: true });
    }
  }
});

describe("extractCodeBlocks", () => {
  it("extracts language, info string, content, and start line for closed top-level blocks", () => {
    const content = [
      "---",
      "name: example",
      "---",
      "",
      "```TOML title=config",
      'key = "value"',
      "```",
      "",
      "````markdown",
      "```yaml",
      "invalid: [",
      "```",
      "````",
    ].join("\n");

    expect(extractCodeBlocks(content)).toEqual([
      {
        language: "toml",
        info: "TOML title=config",
        content: 'key = "value"',
        startLine: 5,
      },
      {
        language: "markdown",
        info: "markdown",
        content: "```yaml\ninvalid: [\n```",
        startLine: 9,
      },
    ]);
  });
});

describe("checkCodeBlocks", () => {
  it("accepts valid toml, yaml, yml, sh, and bash blocks", () => {
    const content = [
      "```toml",
      "[data]",
      'email = "user@example.com"',
      "```",
      "",
      "```yaml",
      "data:",
      "  email: user@example.com",
      "```",
      "",
      "```yml",
      "items:",
      "  - one",
      "  - two",
      "```",
      "",
      "```sh",
      'echo "hello"',
      "```",
      "",
      "```bash",
      'arr=(one two); echo "${arr[0]}"',
      "```",
    ].join("\n");

    expect(checkCodeBlocks(content)).toEqual([]);
  });

  it("allows toml blocks containing Go template expressions", () => {
    const content = [
      "```toml",
      '{{- $email := promptStringOnce . "email" "Email address" -}}',
      "",
      "[data]",
      "  email = {{ $email | quote }}",
      "```",
    ].join("\n");

    expect(checkCodeBlocks(content)).toEqual([]);
  });

  it("rejects invalid toml blocks without Go template expressions", () => {
    const content = ["```toml", "[data", 'key = "value"', "```"].join("\n");

    const errors = checkCodeBlocks(content);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("Line 1: Invalid toml block:");
  });

  it("rejects invalid yaml and yml blocks", () => {
    const content = [
      "```yaml",
      "key: [unclosed",
      "```",
      "",
      "```yml",
      "  bad: indent",
      "next: 1",
      "```",
    ].join("\n");

    const errors = checkCodeBlocks(content);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain("Line 1: Invalid yaml block:");
    expect(errors[1]).toContain("Line 5: Invalid yml block:");
  });

  it("rejects invalid sh and bash blocks", () => {
    const content = [
      "```sh",
      "chezmoi state delete --key=<sha256>",
      "```",
      "",
      "```bash",
      "if true; then",
      "```",
    ].join("\n");

    const errors = checkCodeBlocks(content);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain("Line 1: Invalid sh syntax:");
    expect(errors[1]).toContain("Line 5: Invalid bash syntax:");
  });

  it("ignores non-checked languages and nested blocks inside markdown fences", () => {
    const content = [
      "```gotmpl",
      "{{ if .chezmoi.os }}",
      "```",
      "",
      "````markdown",
      "```toml",
      "[broken",
      "```",
      "````",
    ].join("\n");

    expect(checkCodeBlocks(content)).toEqual([]);
  });
});

describe("validateSkillDir code block integration", () => {
  it("reports code block validation failures for skill markdown files", async () => {
    const root = mkdtempSync(join(tmpdir(), "chezmoi-skills-codeblocks-"));
    temporaryDirectories.push(root);
    const skillDir = join(root, "broken-skill");
    mkdirSync(join(skillDir, "agents"), { recursive: true });
    writeFileSync(
      join(skillDir, "agents", "openai.yaml"),
      'interface:\n  display_name: "Broken skill"\n',
    );
    writeFileSync(
      join(skillDir, "SKILL.md"),
      [
        "---",
        "name: broken-skill",
        "description: Test skill.",
        "---",
        "",
        "```toml",
        "[unclosed",
        "```",
        "",
      ].join("\n"),
    );

    const results = await validateSkillDir(root, "broken-skill");
    const result = results.find(
      (entry) => entry.name === "broken-skill/SKILL.md code blocks",
    );

    expect(result?.valid).toBe(false);
    if (result && !result.valid) {
      expect(result.details).toContain("Line 6: Invalid toml block:");
    }
  });
});

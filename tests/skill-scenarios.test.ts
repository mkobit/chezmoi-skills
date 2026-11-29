import { afterEach, describe, expect, it } from "bun:test";
import { createHash } from "crypto";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join, relative } from "path";

interface ExtractedCodeBlock {
  id: string;
  file: string;
  index: number;
  heading: string;
  lang: string;
  code: string;
  codeHash: string;
}

interface ChezmoiSandbox {
  root: string;
  homeDir: string;
  sourceDir: string;
  destDir: string;
  configPath: string;
  statePath: string;
  cacheDir: string;
}

type SkipCategory =
  | "partial-snippet"
  | "interactive"
  | "external-tool"
  | "placeholder"
  | "display-only";

type ScenarioEntry =
  | {
      kind: "run";
      codeHash: string;
      run: (block: ExtractedCodeBlock, sandbox: ChezmoiSandbox) => void;
    }
  | {
      kind: "skip";
      codeHash: string;
      category: SkipCategory;
      reason: string;
    };

const SKILL_DIR = join(import.meta.dir, "..", "skills", "chezmoi-templating");
const temporaryDirectories: string[] = [];

const sha256Short = (content: string): string =>
  createHash("sha256").update(content).digest("hex").slice(0, 12);

const collectMarkdownFiles = (dir: string): string[] => {
  const results: string[] = [];
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectMarkdownFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      results.push(fullPath);
    }
  }
  return results;
};

const extractCodeBlocksFromMarkdown = (
  relFile: string,
  markdown: string,
): ExtractedCodeBlock[] => {
  const lines = markdown.split(/\r?\n/);
  let lineIndex = 0;

  if (lines[0] === "---") {
    lineIndex = 1;
    while (lineIndex < lines.length && lines[lineIndex] !== "---") {
      lineIndex += 1;
    }
    if (lineIndex < lines.length && lines[lineIndex] === "---") {
      lineIndex += 1;
    }
  }

  const blocks: ExtractedCodeBlock[] = [];
  let currentHeading = "";
  let blockIndex = 0;

  while (lineIndex < lines.length) {
    const line = lines[lineIndex] ?? "";
    const headingMatch = /^#{1,6}\s+(.+)$/.exec(line);
    if (headingMatch?.[1]) {
      currentHeading = headingMatch[1].trim();
      lineIndex += 1;
      continue;
    }

    const openMatch = /^\s{0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (!openMatch) {
      lineIndex += 1;
      continue;
    }

    const fence = openMatch[1] ?? "```";
    const fenceChar = fence[0] ?? "`";
    const fenceLen = fence.length;
    const infoString = (openMatch[2] ?? "").trim();
    const lang = infoString.split(/\s+/)[0] ?? "";

    const codeLines: string[] = [];
    lineIndex += 1;
    while (lineIndex < lines.length) {
      const candidate = lines[lineIndex] ?? "";
      const closeMatch = new RegExp(
        `^\\s{0,3}${fenceChar}{${fenceLen},}\\s*$`,
      ).exec(candidate);
      if (closeMatch) {
        lineIndex += 1;
        break;
      }
      codeLines.push(candidate);
      lineIndex += 1;
    }

    const code = codeLines.join("\n");
    blocks.push({
      id: `${relFile}#${blockIndex}`,
      file: relFile,
      index: blockIndex,
      heading: currentHeading,
      lang,
      code,
      codeHash: sha256Short(code),
    });
    blockIndex += 1;
  }

  return blocks;
};

const extractAllCodeBlocks = (rootDir: string): ExtractedCodeBlock[] => {
  const files = collectMarkdownFiles(rootDir);
  const blocks: ExtractedCodeBlock[] = [];
  for (const filePath of files) {
    const relFile = relative(rootDir, filePath).replaceAll("\\", "/");
    const content = readFileSync(filePath, "utf8");
    blocks.push(...extractCodeBlocksFromMarkdown(relFile, content));
  }
  return blocks;
};

const createSandbox = (): ChezmoiSandbox => {
  const root = mkdtempSync(join(tmpdir(), "chezmoi-skill-scenarios-"));
  temporaryDirectories.push(root);

  const homeDir = join(root, "home");
  const sourceDir = join(root, "source");
  const destDir = join(root, "dest");
  const configDir = join(root, "config");
  const configPath = join(configDir, "chezmoi.toml");
  const statePath = join(configDir, "chezmoistate.boltdb");
  const cacheDir = join(root, "cache");

  mkdirSync(homeDir, { recursive: true });
  mkdirSync(sourceDir, { recursive: true });
  mkdirSync(destDir, { recursive: true });
  mkdirSync(configDir, { recursive: true });
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(configPath, "");

  return {
    root,
    homeDir,
    sourceDir,
    destDir,
    configPath,
    statePath,
    cacheDir,
  };
};

const sandboxEnv = (
  sandbox: ChezmoiSandbox,
): Record<string, string | undefined> => ({
  ...process.env,
  HOME: sandbox.homeDir,
  XDG_CONFIG_HOME: join(sandbox.root, "xdg-config"),
  XDG_DATA_HOME: join(sandbox.root, "xdg-data"),
  XDG_STATE_HOME: join(sandbox.root, "xdg-state"),
  XDG_CACHE_HOME: sandbox.cacheDir,
});

const getChezmoiBin = (label: string): string => {
  const chezmoiBin = Bun.which("chezmoi");
  if (!chezmoiBin) {
    throw new Error(
      `Failed scenario [${label}]: 'chezmoi' binary not found on PATH. Run via 'mise exec -- bun test'.`,
    );
  }
  return chezmoiBin;
};

const runChezmoi = (
  sandbox: ChezmoiSandbox,
  args: string[],
  label: string,
  stdin?: string,
): { stdout: string; stderr: string } => {
  const chezmoiBin = getChezmoiBin(label);
  const fullArgs = [
    chezmoiBin,
    "--source",
    sandbox.sourceDir,
    "--destination",
    sandbox.destDir,
    "--config",
    sandbox.configPath,
    "--persistent-state",
    sandbox.statePath,
    "--cache",
    sandbox.cacheDir,
    "--no-tty",
    ...args,
  ];

  const result = Bun.spawnSync(fullArgs, {
    env: sandboxEnv(sandbox),
    stdin: stdin !== undefined ? Buffer.from(stdin) : undefined,
    stdout: "pipe",
    stderr: "pipe",
  });

  const stdout = result.stdout.toString();
  const stderr = result.stderr.toString();

  if (result.exitCode !== 0) {
    throw new Error(
      [
        `Failing skill scenario: ${label}`,
        `Command: chezmoi ${args.join(" ")}`,
        `Exit code: ${result.exitCode}`,
        stdout ? `Stdout:\n${stdout}` : "",
        stderr ? `Stderr:\n${stderr}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }

  return { stdout, stderr };
};

const runChezmoiShell = (
  sandbox: ChezmoiSandbox,
  script: string,
  label: string,
): { stdout: string; stderr: string } => {
  const chezmoiBin = getChezmoiBin(label);
  const binDir = join(sandbox.root, "bin");
  mkdirSync(binDir, { recursive: true });
  const wrapperPath = join(binDir, "chezmoi");
  const wrapper = [
    "#!/bin/sh",
    `exec "${chezmoiBin}" \\`,
    `  --source "${sandbox.sourceDir}" \\`,
    `  --destination "${sandbox.destDir}" \\`,
    `  --config "${sandbox.configPath}" \\`,
    `  --persistent-state "${sandbox.statePath}" \\`,
    `  --cache "${sandbox.cacheDir}" \\`,
    `  --no-tty \\`,
    `  "$@"`,
    "",
  ].join("\n");
  writeFileSync(wrapperPath, wrapper);
  chmodSync(wrapperPath, 0o755);

  const env = sandboxEnv(sandbox);
  const result = Bun.spawnSync(["sh", "-euc", script], {
    env: {
      ...env,
      PATH: `${binDir}:${env["PATH"] ?? ""}`,
    },
    stdout: "pipe",
    stderr: "pipe",
  });

  const stdout = result.stdout.toString();
  const stderr = result.stderr.toString();

  if (result.exitCode !== 0) {
    throw new Error(
      [
        `Failing shell scenario: ${label}`,
        `Exit code: ${result.exitCode}`,
        stdout ? `Stdout:\n${stdout}` : "",
        stderr ? `Stderr:\n${stderr}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }

  return { stdout, stderr };
};

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    if (existsSync(directory)) {
      rmSync(directory, { recursive: true, force: true });
    }
  }
});

const SCENARIOS: Record<string, ScenarioEntry> = {
  "SKILL.md#0": {
    kind: "skip",
    codeHash: "e12383bf7944",
    category: "display-only",
    reason:
      "Syntax cheat-sheet table with inline descriptions and '...' ellipsis placeholders.",
  },
  "references/prompt-functions.md#0": {
    kind: "run",
    codeHash: "b5dae998abb8",
    run: (block, sandbox) => {
      const { stdout } = runChezmoiShell(sandbox, block.code, block.id);
      expect(stdout).toBe("truealice");
    },
  },
  "references/shared-template-fragments.md#0": {
    kind: "run",
    codeHash: "6cadc6c8be08",
    run: (block, sandbox) => {
      const templatesDir = join(sandbox.sourceDir, ".chezmoitemplates");
      mkdirSync(templatesDir, { recursive: true });
      writeFileSync(join(templatesDir, "part.tmpl"), "os={{ .chezmoi.os }}\n");
      const { stdout } = runChezmoi(
        sandbox,
        ["execute-template"],
        block.id,
        block.code,
      );
      expect(stdout.trim()).toMatch(/^os=\S+$/);
    },
  },
  "references/shared-template-fragments.md#1": {
    kind: "run",
    codeHash: "3d697c55aa97",
    run: (block, sandbox) => {
      const templatesDir = join(sandbox.sourceDir, ".chezmoitemplates");
      mkdirSync(templatesDir, { recursive: true });
      writeFileSync(
        join(templatesDir, "alacritty"),
        "fontsize: {{ .fontsize }}\nfont: {{ .font }}\n",
      );
      const { stdout } = runChezmoi(
        sandbox,
        ["execute-template"],
        block.id,
        block.code,
      );
      expect(stdout).toContain("fontsize: 12");
      expect(stdout).toContain("font: DejaVu Sans Mono");
    },
  },
  "references/shared-template-fragments.md#2": {
    kind: "run",
    codeHash: "879808d38c51",
    run: (block, sandbox) => {
      writeFileSync(
        sandbox.configPath,
        '[data]\nfontsize = 14\nfont = "JetBrains Mono"\n',
      );
      const { stdout } = runChezmoi(
        sandbox,
        ["execute-template"],
        block.id,
        block.code,
      );
      expect(stdout).toBe(
        "some: config\nfontsize: 14\nfont: JetBrains Mono\nmore: config",
      );
    },
  },
  "references/shared-template-fragments.md#3": {
    kind: "run",
    codeHash: "5abb35f08180",
    run: (block, sandbox) => {
      writeFileSync(sandbox.configPath, block.code);
      const { stdout } = runChezmoi(
        sandbox,
        ["data", "--format", "json"],
        block.id,
      );
      const parsed = JSON.parse(stdout) as {
        alacritty?: { small?: { fontsize?: number; font?: string } };
      };
      expect(parsed.alacritty?.small).toEqual({
        fontsize: 12,
        font: "DejaVu Sans Mono",
      });
    },
  },
  "references/shared-template-fragments.md#4": {
    kind: "run",
    codeHash: "6b2926c1de4e",
    run: (block, sandbox) => {
      writeFileSync(
        sandbox.configPath,
        '[data.alacritty.small]\nfontsize = 12\nfont = "DejaVu Sans Mono"\n',
      );
      const templatesDir = join(sandbox.sourceDir, ".chezmoitemplates");
      mkdirSync(templatesDir, { recursive: true });
      writeFileSync(
        join(templatesDir, "alacritty"),
        "fontsize: {{ .fontsize }}\nfont: {{ .font }}\n",
      );
      const { stdout } = runChezmoi(
        sandbox,
        ["execute-template"],
        block.id,
        block.code,
      );
      expect(stdout).toContain("fontsize: 12");
      expect(stdout).toContain("font: DejaVu Sans Mono");
    },
  },
  "references/sprig-functions.md#0": {
    kind: "run",
    codeHash: "81f62890dedb",
    run: (block, sandbox) => {
      const { stdout } = runChezmoi(
        sandbox,
        ["execute-template"],
        block.id,
        `${block.code}\n[[ "hello" | upper ]]`,
      );
      expect(stdout).toContain("HELLO");
    },
  },
  "references/template-readability.md#0": {
    kind: "run",
    codeHash: "6e92b049e3ee",
    run: (block, sandbox) => {
      writeFileSync(
        sandbox.configPath,
        '[data]\nhead = "sbx"\naction = "allow"\n',
      );
      const { stdout } = runChezmoi(
        sandbox,
        ["execute-template"],
        block.id,
        block.code,
      );
      expect(stdout).toContain('echo "matched"');
      expect(stdout).toContain('echo "done"');
    },
  },
  "references/template-readability.md#1": {
    kind: "run",
    codeHash: "a3a204133701",
    run: (block, sandbox) => {
      writeFileSync(
        sandbox.configPath,
        '[data]\nhead = "sbx"\naction = "allow"\n',
      );
      const { stdout } = runChezmoi(
        sandbox,
        ["execute-template"],
        block.id,
        block.code,
      );
      expect(stdout).toBe('#!/bin/sh\necho "matched"\necho "done"');
    },
  },
  "references/template-readability.md#2": {
    kind: "run",
    codeHash: "d6a2ca372d27",
    run: (block, sandbox) => {
      const { stdout } = runChezmoi(
        sandbox,
        ["execute-template"],
        block.id,
        block.code,
      );
      expect(stdout).toContain("#!/bin/sh");
    },
  },
  "references/template-readability.md#3": {
    kind: "run",
    codeHash: "72f20da9a873",
    run: (block, sandbox) => {
      const { stdout } = runChezmoi(
        sandbox,
        ["execute-template"],
        block.id,
        block.code,
      );
      if (process.platform === "linux") {
        expect(stdout).toBe('#!/bin/sh\necho "matched"');
      } else {
        expect(stdout).toBe("#!/bin/sh");
      }
    },
  },
  "references/template-readability.md#4": {
    kind: "run",
    codeHash: "d76bedca4531",
    run: (block, sandbox) => {
      writeFileSync(sandbox.configPath, '[data]\nhead = "sbx status"\n');
      const { stdout } = runChezmoi(
        sandbox,
        ["execute-template"],
        block.id,
        block.code,
      );
      expect(stdout).toBe('#!/bin/sh\necho "matched"');
    },
  },
  "references/template-readability.md#5": {
    kind: "run",
    codeHash: "1587ab92dddb",
    run: (block, sandbox) => {
      const { stdout } = runChezmoi(
        sandbox,
        ["execute-template"],
        block.id,
        block.code,
      );
      expect(stdout).toMatch(/^host=\S+$/);
    },
  },
  "references/template-readability.md#6": {
    kind: "run",
    codeHash: "4be1585f7532",
    run: (block, sandbox) => {
      const { stdout } = runChezmoi(
        sandbox,
        ["execute-template"],
        block.id,
        block.code,
      );
      expect(stdout).toMatch(/^host=\S+$/);
    },
  },
};

const extractedBlocks = extractAllCodeBlocks(SKILL_DIR);

describe("chezmoi-templating extracted code-block scenarios", () => {
  it("maps every extracted code block exhaustively without drift", () => {
    const extractedById = new Map(extractedBlocks.map((b) => [b.id, b]));
    const unmapped = extractedBlocks
      .filter((b) => !(b.id in SCENARIOS))
      .map((b) => `${b.id} (heading: "${b.heading}", hash: ${b.codeHash})`);
    const orphaned = Object.keys(SCENARIOS).filter(
      (id) => !extractedById.has(id),
    );
    const drifted = extractedBlocks
      .filter((b) => {
        const entry = SCENARIOS[b.id];
        return entry !== undefined && entry.codeHash !== b.codeHash;
      })
      .map(
        (b) =>
          `${b.id}: expected ${SCENARIOS[b.id]?.codeHash}, got ${b.codeHash}`,
      );

    expect(unmapped).toEqual([]);
    expect(orphaned).toEqual([]);
    expect(drifted).toEqual([]);
  });

  for (const block of extractedBlocks) {
    const entry = SCENARIOS[block.id];
    if (!entry) {
      continue;
    }

    if (entry.kind === "run") {
      it(`runs ${block.id} (${block.heading || "intro"})`, () => {
        const sandbox = createSandbox();
        entry.run(block, sandbox);
      });
    } else {
      it(`skips ${block.id} (${entry.category}: ${entry.reason})`, () => {
        expect(entry.reason.trim().length).toBeGreaterThan(0);
      });
    }
  }
});

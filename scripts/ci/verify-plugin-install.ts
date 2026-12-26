import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { Command } from "commander";
import { z } from "zod";

type TargetName = "agy" | "claude" | "codex";

const ALL_TARGETS: TargetName[] = ["agy", "claude", "codex"];

const AgyValidateSchema = z.object({
  name: z.string(),
  components: z.object({
    skills: z.number(),
  }),
  findings: z.array(
    z.object({
      severity: z.string(),
      file: z.string().optional(),
      message: z.string(),
    }),
  ),
});

const AgyPluginListSchema = z.array(
  z.object({
    name: z.string(),
    enabled: z.boolean(),
    path: z.string(),
    skills: z.array(z.string()),
  }),
);

const ClaudePluginListSchema = z.array(
  z.object({
    id: z.string(),
    enabled: z.boolean(),
    installPath: z.string().optional(),
  }),
);

const CodexPluginAddSchema = z.object({
  pluginId: z.string(),
  installedPath: z.string(),
});

const CodexPluginListSchema = z.object({
  installed: z.array(
    z.object({
      pluginId: z.string(),
      installed: z.boolean(),
      enabled: z.boolean(),
    }),
  ),
});

interface CommandOutput {
  exitCode: number;
  stdout: string;
  stderr: string;
}

function runCommand(
  args: string[],
  options: { cwd: string; env: Record<string, string | undefined> },
): CommandOutput {
  const proc = Bun.spawnSync(args, {
    cwd: options.cwd,
    env: options.env,
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    exitCode: proc.exitCode ?? 1,
    stdout: proc.stdout.toString(),
    stderr: proc.stderr.toString(),
  };
}

function assertCommandOk(
  label: string,
  args: string[],
  options: { cwd: string; env: Record<string, string | undefined> },
): CommandOutput {
  const result = runCommand(args, options);
  if (result.exitCode !== 0) {
    throw new Error(
      `${label} failed (exit ${result.exitCode}):\nstdout: ${result.stdout}\nstderr: ${result.stderr}`,
    );
  }
  return result;
}

function discoverExpectedSkills(repoDir: string): string[] {
  const skillsDir = join(repoDir, "skills");
  if (!existsSync(skillsDir)) {
    throw new Error(`Skills directory not found at ${skillsDir}`);
  }
  const entries = readdirSync(skillsDir, { withFileTypes: true });
  const skills = entries
    .filter(
      (entry) =>
        entry.isDirectory() &&
        existsSync(join(skillsDir, entry.name, "SKILL.md")),
    )
    .map((entry) => entry.name)
    .sort();
  if (skills.length === 0) {
    throw new Error(`No skills found under ${skillsDir}`);
  }
  return skills;
}

function createCleanRepoCopy(repoDir: string, destDir: string): void {
  const skipNames = new Set(["node_modules", "eval_results", ".worktrees"]);
  cpSync(repoDir, destDir, {
    recursive: true,
    filter: (src) => {
      const name = basename(src);
      if (skipNames.has(name)) {
        return false;
      }
      if (name === "fsmonitor--daemon.ipc") {
        return false;
      }
      return true;
    },
  });
}

function createIsolatedEnv(
  tmpRoot: string,
  tool: TargetName,
): Record<string, string | undefined> {
  const base = join(tmpRoot, `isolated-${tool}`);
  const home = join(base, "home");
  const codexHome = join(base, "codex-home");
  const xdgConfig = join(base, "xdg-config");
  const xdgData = join(base, "xdg-data");
  const xdgState = join(base, "xdg-state");
  const xdgCache = join(base, "xdg-cache");

  for (const dir of [home, codexHome, xdgConfig, xdgData, xdgState, xdgCache]) {
    mkdirSync(dir, { recursive: true });
  }

  const env: Record<string, string | undefined> = {
    ...process.env,
    HOME: home,
    CODEX_HOME: codexHome,
    XDG_CONFIG_HOME: xdgConfig,
    XDG_DATA_HOME: xdgData,
    XDG_STATE_HOME: xdgState,
    XDG_CACHE_HOME: xdgCache,
  };
  delete env.CLAUDE_CONFIG_DIR;
  return env;
}

function verifyInstalledSkillsOnDisk(
  label: string,
  skillsRoot: string,
  expectedSkills: string[],
): void {
  const missing = expectedSkills.filter(
    (skill) => !existsSync(join(skillsRoot, skill, "SKILL.md")),
  );
  if (missing.length > 0) {
    throw new Error(
      `${label}: missing SKILL.md under ${skillsRoot} for: ${missing.join(", ")}`,
    );
  }
}

function verifyAgy(
  repoDir: string,
  repoCopy: string,
  expectedSkills: string[],
  tmpRoot: string,
): void {
  const env = createIsolatedEnv(tmpRoot, "agy");

  const validateOut = assertCommandOk(
    "agy plugin validate",
    ["agy", "plugin", "validate", ".", "--json"],
    { cwd: repoDir, env },
  );
  const validated = AgyValidateSchema.parse(JSON.parse(validateOut.stdout));

  if (validated.components.skills !== expectedSkills.length) {
    throw new Error(
      `agy validate reported ${validated.components.skills} skills, expected ${expectedSkills.length}`,
    );
  }

  const disallowedFindings = validated.findings.filter((finding) => {
    if (finding.severity === "error") {
      return true;
    }
    if (finding.severity === "warning" && finding.file !== "AGENTS.md") {
      return true;
    }
    return false;
  });

  if (disallowedFindings.length > 0) {
    throw new Error(
      `agy validate reported disallowed findings:\n${JSON.stringify(disallowedFindings, null, 2)}`,
    );
  }

  assertCommandOk(
    "agy plugin install",
    ["agy", "plugin", "install", repoCopy],
    {
      cwd: repoDir,
      env,
    },
  );

  const listOut = assertCommandOk(
    "agy plugin list",
    ["agy", "plugin", "list", "--json"],
    { cwd: repoDir, env },
  );
  const plugins = AgyPluginListSchema.parse(JSON.parse(listOut.stdout));
  const plugin = plugins.find((p) => p.name === "chezmoi");

  if (!plugin || !plugin.enabled) {
    throw new Error(
      `agy plugin list missing enabled 'chezmoi' plugin: ${listOut.stdout}`,
    );
  }

  const missingInList = expectedSkills.filter(
    (skill) => !plugin.skills.includes(skill),
  );
  if (missingInList.length > 0) {
    throw new Error(
      `agy plugin list missing skills: ${missingInList.join(", ")}`,
    );
  }

  verifyInstalledSkillsOnDisk(
    "agy",
    join(plugin.path, "skills"),
    expectedSkills,
  );
  console.log(
    `✅ agy: validated and installed ${expectedSkills.length} skills`,
  );
}

function verifyClaude(
  repoDir: string,
  repoCopy: string,
  expectedSkills: string[],
  tmpRoot: string,
): void {
  const env = createIsolatedEnv(tmpRoot, "claude");

  assertCommandOk(
    "claude plugin validate",
    ["claude", "plugin", "validate", "."],
    {
      cwd: repoDir,
      env,
    },
  );

  assertCommandOk(
    "claude plugin marketplace add",
    ["claude", "plugin", "marketplace", "add", repoCopy],
    { cwd: repoDir, env },
  );

  assertCommandOk(
    "claude plugin install",
    ["claude", "plugin", "install", "chezmoi@chezmoi-skills"],
    { cwd: repoDir, env },
  );

  const listOut = assertCommandOk(
    "claude plugin list",
    ["claude", "plugin", "list", "--json"],
    { cwd: repoDir, env },
  );
  const plugins = ClaudePluginListSchema.parse(JSON.parse(listOut.stdout));
  const plugin = plugins.find((p) => p.id === "chezmoi@chezmoi-skills");

  if (!plugin || !plugin.enabled || !plugin.installPath) {
    throw new Error(
      `claude plugin list missing enabled 'chezmoi@chezmoi-skills' with installPath: ${listOut.stdout}`,
    );
  }

  verifyInstalledSkillsOnDisk(
    "claude",
    join(plugin.installPath, "skills"),
    expectedSkills,
  );
  console.log(
    `✅ claude: validated and installed ${expectedSkills.length} skills`,
  );
}

function verifyCodex(
  repoDir: string,
  repoCopy: string,
  expectedSkills: string[],
  tmpRoot: string,
): void {
  const env = createIsolatedEnv(tmpRoot, "codex");

  assertCommandOk(
    "codex plugin marketplace add",
    ["codex", "plugin", "marketplace", "add", repoCopy],
    { cwd: repoDir, env },
  );

  const addOut = assertCommandOk(
    "codex plugin add",
    ["codex", "plugin", "add", "chezmoi@chezmoi-skills", "--json"],
    { cwd: repoDir, env },
  );
  const added = CodexPluginAddSchema.parse(JSON.parse(addOut.stdout));
  if (added.pluginId !== "chezmoi@chezmoi-skills") {
    throw new Error(
      `codex plugin add returned unexpected pluginId: ${added.pluginId}`,
    );
  }

  const listOut = assertCommandOk(
    "codex plugin list",
    ["codex", "plugin", "list", "--json"],
    { cwd: repoDir, env },
  );
  const listed = CodexPluginListSchema.parse(JSON.parse(listOut.stdout));
  const plugin = listed.installed.find(
    (p) => p.pluginId === "chezmoi@chezmoi-skills",
  );

  if (!plugin || !plugin.installed || !plugin.enabled) {
    throw new Error(
      `codex plugin list missing enabled 'chezmoi@chezmoi-skills': ${listOut.stdout}`,
    );
  }

  verifyInstalledSkillsOnDisk(
    "codex",
    join(added.installedPath, "skills"),
    expectedSkills,
  );
  console.log(
    `✅ codex: validated and installed ${expectedSkills.length} skills`,
  );
}

function parseTargetList(raw: string): TargetName[] {
  const items = raw
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  const targets: TargetName[] = [];
  for (const item of items) {
    if (item !== "agy" && item !== "claude" && item !== "codex") {
      throw new Error(
        `Unsupported target "${item}". Supported targets: ${ALL_TARGETS.join(", ")}`,
      );
    }
    targets.push(item);
  }
  return targets;
}

function main(): void {
  const program = new Command();
  program
    .option("--repo-dir <dir>", "Repository root directory", process.cwd())
    .option(
      "--targets <list>",
      "Comma-separated CLIs to verify (agy,claude,codex)",
      ALL_TARGETS.join(","),
    )
    .option(
      "--allow-missing <list>",
      "Comma-separated CLIs allowed to be absent on PATH",
      "",
    )
    .parse(process.argv);

  const opts = program.opts<{
    repoDir: string;
    targets: string;
    allowMissing: string;
  }>();

  const repoDir = resolve(opts.repoDir);
  const targets = parseTargetList(opts.targets);
  const allowMissing = new Set(parseTargetList(opts.allowMissing));
  const expectedSkills = discoverExpectedSkills(repoDir);

  console.log(
    `Discovered ${expectedSkills.length} skills: ${expectedSkills.join(", ")}`,
  );

  const tmpRoot = mkdtempSync(join(tmpdir(), "verify-plugin-install-"));
  try {
    const repoCopy = join(tmpRoot, "repo");
    createCleanRepoCopy(repoDir, repoCopy);

    for (const target of targets) {
      if (!Bun.which(target)) {
        if (allowMissing.has(target)) {
          console.warn(`⚠️ Skipping ${target}: binary not found on PATH`);
          continue;
        }
        throw new Error(`Required CLI '${target}' not found on PATH`);
      }

      switch (target) {
        case "agy":
          verifyAgy(repoDir, repoCopy, expectedSkills, tmpRoot);
          break;
        case "claude":
          verifyClaude(repoDir, repoCopy, expectedSkills, tmpRoot);
          break;
        case "codex":
          verifyCodex(repoDir, repoCopy, expectedSkills, tmpRoot);
          break;
      }
    }
  } finally {
    rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main();

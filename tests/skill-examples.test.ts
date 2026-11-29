import { afterEach, describe, expect, it } from "bun:test";
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";

interface ChezmoiSandbox {
  root: string;
  homeDir: string;
  sourceDir: string;
  destDir: string;
  configPath: string;
  statePath: string;
  cacheDir: string;
}

const temporaryDirectories: string[] = [];

const createSandbox = (): ChezmoiSandbox => {
  const root = mkdtempSync(join(tmpdir(), "chezmoi-skill-examples-"));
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

const runChezmoi = (
  sandbox: ChezmoiSandbox,
  args: string[],
  exampleLabel: string,
): { stdout: string; stderr: string } => {
  const chezmoiBin = Bun.which("chezmoi");
  if (!chezmoiBin) {
    throw new Error(
      `Failed example [${exampleLabel}]: 'chezmoi' binary not found on PATH. Run via 'mise exec -- bun test'.`,
    );
  }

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
    env: {
      ...process.env,
      HOME: sandbox.homeDir,
      XDG_CONFIG_HOME: join(sandbox.root, "xdg-config"),
      XDG_DATA_HOME: join(sandbox.root, "xdg-data"),
      XDG_STATE_HOME: join(sandbox.root, "xdg-state"),
      XDG_CACHE_HOME: sandbox.cacheDir,
    },
    stdout: "pipe",
    stderr: "pipe",
  });

  const stdout = result.stdout.toString();
  const stderr = result.stderr.toString();

  if (result.exitCode !== 0) {
    throw new Error(
      [
        `Failing skill example: ${exampleLabel}`,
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

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    if (existsSync(directory)) {
      rmSync(directory, { recursive: true, force: true });
    }
  }
});

describe("documented chezmoi CLI examples", () => {
  it("verifies prompt-functions.md execute-template --init examples", () => {
    const sandbox = createSandbox();

    const boolResult = runChezmoi(
      sandbox,
      [
        "execute-template",
        "--init",
        "--promptBool=useGpg=true",
        '{{ promptBool "useGpg" }}',
      ],
      "prompt-functions.md: promptBool override",
    );
    expect(boolResult.stdout.trim()).toBe("true");

    const stringResult = runChezmoi(
      sandbox,
      [
        "execute-template",
        "--init",
        "--promptString=username=alice",
        '{{ promptString "username" }}',
      ],
      "prompt-functions.md: promptString override",
    );
    expect(stringResult.stdout.trim()).toBe("alice");
  });

  it("verifies add.md flag examples", () => {
    const sandbox = createSandbox();

    writeFileSync(join(sandbox.destDir, ".bashrc"), "# bashrc\n");
    writeFileSync(join(sandbox.destDir, ".gitconfig"), "[user]\n");
    mkdirSync(join(sandbox.destDir, ".vim"), { recursive: true });
    writeFileSync(join(sandbox.destDir, ".vim", "init.vim"), "set number\n");
    mkdirSync(join(sandbox.destDir, ".oh-my-zsh"), { recursive: true });
    writeFileSync(
      join(sandbox.destDir, ".oh-my-zsh", "custom.zsh"),
      "# custom\n",
    );

    runChezmoi(
      sandbox,
      ["add", join(sandbox.destDir, ".bashrc")],
      "add.md: chezmoi add ~/.bashrc",
    );
    expect(existsSync(join(sandbox.sourceDir, "dot_bashrc"))).toBe(true);

    runChezmoi(
      sandbox,
      ["add", join(sandbox.destDir, ".gitconfig"), "--template"],
      "add.md: chezmoi add ~/.gitconfig --template",
    );
    expect(existsSync(join(sandbox.sourceDir, "dot_gitconfig.tmpl"))).toBe(
      true,
    );

    runChezmoi(
      sandbox,
      ["add", join(sandbox.destDir, ".vim"), "--recursive"],
      "add.md: chezmoi add ~/.vim --recursive",
    );
    expect(existsSync(join(sandbox.sourceDir, "dot_vim", "init.vim"))).toBe(
      true,
    );

    runChezmoi(
      sandbox,
      ["add", join(sandbox.destDir, ".oh-my-zsh"), "--exact", "--recursive"],
      "add.md: chezmoi add ~/.oh-my-zsh --exact --recursive",
    );
    expect(
      existsSync(join(sandbox.sourceDir, "exact_dot_oh-my-zsh", "custom.zsh")),
    ).toBe(true);
  });

  it("verifies apply.md flag examples", () => {
    const sandbox = createSandbox();
    const markerPath = join(sandbox.root, "script-ran.txt");

    writeFileSync(join(sandbox.sourceDir, "dot_bashrc"), "# managed bashrc\n");
    writeFileSync(join(sandbox.sourceDir, "dot_zshrc"), "# managed zshrc\n");
    writeFileSync(
      join(sandbox.sourceDir, "run_once_mark.sh"),
      `#!/bin/sh\ntouch "${markerPath}"\n`,
      { mode: 0o755 },
    );

    const dryRun = runChezmoi(
      sandbox,
      ["apply", "--dry-run", "--verbose"],
      "apply.md: chezmoi apply --dry-run --verbose",
    );
    expect(dryRun.stdout).toContain(".bashrc");
    expect(existsSync(join(sandbox.destDir, ".bashrc"))).toBe(false);

    runChezmoi(
      sandbox,
      ["apply", "--exclude", "scripts"],
      "apply.md: chezmoi apply --exclude scripts",
    );
    expect(readFileSync(join(sandbox.destDir, ".bashrc"), "utf8")).toBe(
      "# managed bashrc\n",
    );
    expect(existsSync(markerPath)).toBe(false);

    writeFileSync(join(sandbox.destDir, ".bashrc"), "# locally edited\n");
    runChezmoi(
      sandbox,
      ["apply", "--force", join(sandbox.destDir, ".bashrc")],
      "apply.md: chezmoi apply --force ~/.bashrc",
    );
    expect(readFileSync(join(sandbox.destDir, ".bashrc"), "utf8")).toBe(
      "# managed bashrc\n",
    );
  });

  it("verifies chattr.md attribute modifier examples", () => {
    const sandbox = createSandbox();

    writeFileSync(join(sandbox.sourceDir, "dot_bashrc"), "# bashrc\n");
    mkdirSync(join(sandbox.sourceDir, "dot_local", "bin"), {
      recursive: true,
    });
    writeFileSync(
      join(sandbox.sourceDir, "dot_local", "bin", "deploy"),
      "#!/bin/sh\n",
    );
    writeFileSync(join(sandbox.sourceDir, "dot_zshrc.tmpl"), "# zshrc\n");

    runChezmoi(
      sandbox,
      ["chattr", "+template", join(sandbox.destDir, ".bashrc")],
      "chattr.md: chezmoi chattr +template ~/.bashrc",
    );
    expect(existsSync(join(sandbox.sourceDir, "dot_bashrc.tmpl"))).toBe(true);

    runChezmoi(
      sandbox,
      [
        "chattr",
        "+private,+executable",
        join(sandbox.destDir, ".local", "bin", "deploy"),
      ],
      "chattr.md: chezmoi chattr +private,+executable ~/.local/bin/deploy",
    );
    expect(
      existsSync(
        join(
          sandbox.sourceDir,
          "dot_local",
          "bin",
          "private_executable_deploy",
        ),
      ),
    ).toBe(true);

    runChezmoi(
      sandbox,
      ["chattr", "--", "-template", join(sandbox.destDir, ".zshrc")],
      "chattr.md: chezmoi chattr -- -template ~/.zshrc",
    );
    expect(existsSync(join(sandbox.sourceDir, "dot_zshrc"))).toBe(true);
    expect(existsSync(join(sandbox.sourceDir, "dot_zshrc.tmpl"))).toBe(false);
  });

  it("verifies conditional-ignore.md inspection examples", () => {
    const sandbox = createSandbox();

    writeFileSync(
      join(sandbox.sourceDir, ".chezmoiignore"),
      [
        "ignored.txt",
        '{{- if ne .chezmoi.hostname "work-laptop" }}',
        ".work",
        "{{- end }}",
        "",
      ].join("\n"),
    );
    writeFileSync(join(sandbox.sourceDir, "ignored.txt"), "skip\n");
    writeFileSync(join(sandbox.sourceDir, "dot_work"), "work\n");

    const ignored = runChezmoi(
      sandbox,
      ["ignored"],
      "conditional-ignore.md: chezmoi ignored",
    );
    expect(ignored.stdout).toContain("ignored.txt");

    const rendered = runChezmoi(
      sandbox,
      ["execute-template", "-f", join(sandbox.sourceDir, ".chezmoiignore")],
      "conditional-ignore.md: chezmoi execute-template -f .chezmoiignore",
    );
    expect(rendered.stdout).toContain("ignored.txt");
  });

  it("verifies state-management.md state subcommand examples", () => {
    const sandbox = createSandbox();

    runChezmoi(
      sandbox,
      [
        "state",
        "set",
        "--bucket=scriptState",
        "--key=exampleScript",
        '--value={"name":"exampleScript"}',
      ],
      "state-management.md: chezmoi state set",
    );

    const dump = runChezmoi(
      sandbox,
      ["state", "dump"],
      "state-management.md: chezmoi state dump",
    );
    expect(dump.stdout).toContain("scriptState");
    expect(dump.stdout).toContain("exampleScript");

    const bucket = runChezmoi(
      sandbox,
      ["state", "get-bucket", "--bucket=scriptState"],
      "state-management.md: chezmoi state get-bucket --bucket=scriptState",
    );
    expect(bucket.stdout).toContain("exampleScript");

    runChezmoi(
      sandbox,
      ["state", "delete-bucket", "--bucket=scriptState"],
      "state-management.md: chezmoi state delete-bucket --bucket=scriptState",
    );

    const afterDelete = runChezmoi(
      sandbox,
      ["state", "get-bucket", "--bucket=scriptState"],
      "state-management.md: chezmoi state get-bucket after delete",
    );
    expect(afterDelete.stdout).not.toContain("exampleScript");

    runChezmoi(
      sandbox,
      [
        "state",
        "set",
        "--bucket=entryState",
        "--key=exampleEntry",
        '--value={"contentsSHA256":"abc"}',
      ],
      "state-management.md: chezmoi state set entryState",
    );

    const beforeDeleteEntry = runChezmoi(
      sandbox,
      ["state", "get-bucket", "--bucket=entryState"],
      "state-management.md: chezmoi state get-bucket entryState before delete",
    );
    expect(beforeDeleteEntry.stdout).toContain("exampleEntry");

    runChezmoi(
      sandbox,
      ["state", "delete-bucket", "--bucket=entryState"],
      "state-management.md: chezmoi state delete-bucket --bucket=entryState",
    );

    const afterDeleteEntry = runChezmoi(
      sandbox,
      ["state", "get-bucket", "--bucket=entryState"],
      "state-management.md: chezmoi state get-bucket entryState after delete",
    );
    expect(afterDeleteEntry.stdout).not.toContain("exampleEntry");
  });
});

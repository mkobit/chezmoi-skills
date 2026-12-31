import { describe, expect, test } from "bun:test";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

const workflow = z.object({
  jobs: z.object({
    "release-please": z.object({
      steps: z.array(
        z.object({ name: z.string().optional(), run: z.string().optional() }),
      ),
    }),
  }),
});

const steps = workflow.parse(
  Bun.YAML.parse(
    await Bun.file(
      join(import.meta.dir, "../.github/workflows/release-please.yml"),
    ).text(),
  ),
).jobs["release-please"].steps;

const date = Bun.which("gdate") ?? Bun.which("date");
const haveWorkflowTools =
  Bun.which("bash") !== null &&
  Bun.which("jq") !== null &&
  date !== null &&
  Bun.spawnSync([date, "--version"]).exitCode === 0;
const sha = "a".repeat(40);

interface Scenario {
  now?: string;
  openVersion?: string;
  tags?: readonly string[];
  candidate?: string;
  manifestChanged?: boolean;
  manifestVersion?: string;
  expectedTag?: string;
  httpStatus?: number;
}

function runStep(name: string, scenario: Scenario) {
  const script = steps.find((step) => step.name === name)?.run;
  if (script === undefined) {
    throw new Error("Missing workflow run step " + name);
  }

  const dir = mkdtempSync(join(tmpdir(), "chezmoi-release-"));
  const outputPath = join(dir, "github-output");
  try {
    for (const tool of ["date", "gh", "npx"]) {
      symlinkSync(
        join(import.meta.dir, "fixtures/release-please-tools.sh"),
        join(dir, tool),
      );
    }
    writeFileSync(outputPath, "");
    const result = Bun.spawnSync(["bash", "-c", script], {
      cwd: dir,
      env: {
        PATH: dir + ":" + process.env.PATH,
        HOME: dir,
        GH_TOKEN: "fake-release-token",
        GITHUB_OUTPUT: outputPath,
        GITHUB_REPOSITORY: "test/repo",
        GITHUB_SHA: sha,
        CANDIDATE: scenario.candidate ?? "",
        TEST_DATE_BIN: date ?? "",
        TEST_NOW: scenario.now ?? "2026-01-05T00:04:00Z",
        TEST_OPEN_PRS: JSON.stringify(
          scenario.openVersion === undefined
            ? []
            : [{ number: 1, title: "chore: release " + scenario.openVersion }],
        ),
        TEST_TAGS: JSON.stringify(scenario.tags ?? []),
        TEST_MANIFEST_CHANGED: String(scenario.manifestChanged ?? false),
        TEST_VERSION: scenario.manifestVersion ?? "",
        TEST_EXPECTED_TAG: scenario.expectedTag ?? "",
        TEST_HTTP_STATUS: String(scenario.httpStatus ?? 404),
        TZ: "Pacific/Honolulu",
      },
    });
    return {
      exitCode: result.exitCode,
      stdout: result.stdout.toString().trim(),
      stderr: result.stderr.toString().trim(),
      outputs: readFileSync(outputPath, "utf8").trim(),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe.skipIf(!haveWorkflowTools)("Release Please workflow", () => {
  const tags = ["2026.105.1", "2026.105.2", "2026.105.3-rc.1", "v2026.105.8"];
  const nextDay = "2026-01-06T00:04:00Z";
  const allocation: [string, Scenario, string][] = [
    ["starts at one in a single-digit month", {}, "2026.105.1"],
    [
      "increments after stable tags on the same UTC day",
      { tags },
      "2026.105.3",
    ],
    ["starts at one on a new UTC day", { now: nextDay, tags }, "2026.106.1"],
    [
      "reuses an open stable version on the same day",
      { tags, openVersion: "2026.105.4" },
      "2026.105.4",
    ],
    [
      "reuses an open stable version after UTC midnight",
      { now: nextDay, tags, openVersion: "2026.105.4" },
      "2026.105.4",
    ],
    [
      "starts a new version when the open version has a tag",
      { now: nextDay, tags, openVersion: "2026.105.2" },
      "2026.106.1",
    ],
    [
      "keeps a stable version with similarly named tags",
      {
        now: nextDay,
        tags: ["2026.105.40", "2026.105.4-rc.1"],
        openVersion: "2026.105.4",
      },
      "2026.105.4",
    ],
    [
      "uses the current UTC day for a manual candidate",
      { now: nextDay, tags, openVersion: "2026.105.4", candidate: "2" },
      "2026.106.1-rc.2",
    ],
  ];
  test.each(allocation)("%s", (_name, scenario, version) => {
    expect(runStep("Open a CalVer release PR", scenario)).toEqual({
      exitCode: 0,
      stdout: version,
      stderr: "",
      outputs: "",
    });
  });

  const publishStep = "Check the release version on main";
  const release: Scenario = {
    now: nextDay,
    manifestChanged: true,
    manifestVersion: "2026.105.4",
    expectedTag: "2026.105.4",
  };

  test("selects the unprefixed tag recorded before UTC midnight", () => {
    expect(runStep(publishStep, release)).toEqual({
      exitCode: 0,
      stdout: "",
      stderr: "",
      outputs: "manifest_changed=true\npublish=true",
    });
  });

  test("skips publication when the tag exists", () => {
    expect(
      runStep(publishStep, { ...release, tags: ["2026.105.4"] }),
    ).toMatchObject({
      exitCode: 0,
      outputs: "manifest_changed=true",
    });
  });

  test("skips publication when the manifest did not change", () => {
    expect(runStep(publishStep, {})).toMatchObject({
      exitCode: 0,
      outputs: "",
    });
  });

  test("fails without enabling publish on a permission error", () => {
    expect(runStep(publishStep, { ...release, httpStatus: 403 })).toMatchObject(
      {
        exitCode: 1,
        outputs: "manifest_changed=true",
      },
    );
  });

  test("selects the SHA prerelease tag from the UTC commit date", () => {
    const tag = "2026.106.1-dev.g" + sha;
    expect(
      runStep("Publish a main SHA prerelease", {
        now: nextDay,
        expectedTag: tag,
      }),
    ).toMatchObject({
      exitCode: 0,
      stdout: tag,
    });
  });
});

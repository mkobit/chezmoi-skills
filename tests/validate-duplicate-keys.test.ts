import { afterEach, describe, expect, it } from "bun:test";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  findJsonDuplicateKeys,
  findYamlDuplicateKeys,
  listConfigFiles,
  validateDuplicateKeys,
} from "../scripts/skills/validate/duplicate-keys";

const temporaryDirectories: string[] = [];

const createTempRoot = () => {
  const root = mkdtempSync(join(tmpdir(), "chezmoi-skills-dupe-keys-"));
  temporaryDirectories.push(root);
  return root;
};

afterEach(() => {
  while (temporaryDirectories.length > 0) {
    const dir = temporaryDirectories.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("findJsonDuplicateKeys", () => {
  it("detects top-level and nested duplicate keys in JSON", () => {
    const errors = findJsonDuplicateKeys(
      '{\n  "a": 1,\n  "nested": {\n    "x": true,\n    "x": false\n  },\n  "a": 2\n}\n',
    );
    expect(errors).toEqual([
      'Duplicate key "x" at line 5',
      'Duplicate key "a" at line 7',
    ]);
  });

  it("allows identical keys in separate objects and array items", () => {
    const errors = findJsonDuplicateKeys(
      '{"items": [{"id": 1}, {"id": 2}], "other": {"id": 3}}',
    );
    expect(errors).toEqual([]);
  });

  it("handles JSONC comments and trailing commas without false positives", () => {
    const errors = findJsonDuplicateKeys(
      [
        "{",
        '  // "a": 1,',
        '  /* "a": 2, */',
        '  "a": "https://example.com:8080",',
        '  "b": "value with \\"quote\\": 1",',
        "}",
      ].join("\n"),
    );
    expect(errors).toEqual([]);
  });

  it("detects duplicate keys in JSONC", () => {
    const errors = findJsonDuplicateKeys(
      '{\n  // comment\n  "a": 1,\n  "a": 2,\n}\n',
    );
    expect(errors).toEqual(['Duplicate key "a" at line 4']);
  });
});

describe("findYamlDuplicateKeys", () => {
  it("detects duplicate keys in block and flow mappings", () => {
    const blockErrors = findYamlDuplicateKeys("a: 1\na: 2\n");
    expect(blockErrors.length).toBe(1);
    expect(blockErrors[0]).toContain("Map keys must be unique");

    const flowErrors = findYamlDuplicateKeys("obj: { a: 1, a: 2 }\n");
    expect(flowErrors.length).toBe(1);
    expect(flowErrors[0]).toContain("Map keys must be unique");
  });

  it("ignores key-like lines inside block scalars and still checks sibling keys", () => {
    const errors = findYamlDuplicateKeys(
      "steps:\n  - run: |\n      a: 1\n      a: 2\n  - run: >-\n      b: 1\n      b: 2\n  - run: |+\n      c: 1\n      c: 2\n",
    );
    expect(errors).toEqual([]);

    expect(
      findYamlDuplicateKeys(
        "steps:\n  - run: |\n      echo hi\n    name: after-scalar\n",
      ),
    ).toEqual([]);

    expect(
      findYamlDuplicateKeys(
        "steps:\n  - run: |\n      echo hi\n    run: duplicate\n",
      ),
    ).toEqual(['Map keys must be unique: duplicate key "run" at line 4']);
  });

  it("detects duplicate keys in nested block mappings", () => {
    const errors = findYamlDuplicateKeys(
      "outer:\n  a: 1\n  b: 2\n  a: 3\nother:\n  a: 4\n",
    );
    expect(errors.length).toBe(1);
    expect(errors[0]).toContain('duplicate key "a" at line 4');
  });

  it("handles nested flow mappings and flow sequences", () => {
    expect(
      findYamlDuplicateKeys("obj: { a: 1, nested: { x: 1, x: 2 } }\n"),
    ).toEqual(['Map keys must be unique: duplicate key "x" at line 1']);
    expect(findYamlDuplicateKeys("items: [{ id: 1 }, { id: 2 }]\n")).toEqual(
      [],
    );
    expect(
      findYamlDuplicateKeys(
        'obj: {\n  a: 1,\n  # a: 2\n  b: "http://example.com:8080",\n  a: 3\n}\n',
      ),
    ).toEqual(['Map keys must be unique: duplicate key "a" at line 5']);
  });

  it("scopes sequence items independently while catching duplicates inside an item", () => {
    expect(
      findYamlDuplicateKeys(
        "steps:\n  - name: first\n    run: echo 1\n  - name: second\n    run: echo 2\n",
      ),
    ).toEqual([]);
    expect(
      findYamlDuplicateKeys("steps:\n  - name: first\n    name: duplicate\n"),
    ).toEqual(['Map keys must be unique: duplicate key "name" at line 3']);
  });

  it("resets scope across multi-document streams", () => {
    expect(findYamlDuplicateKeys("a: 1\n---\na: 2\n...\n---\na: 3\n")).toEqual(
      [],
    );
    expect(findYamlDuplicateKeys("a: 1\n---\nb: 1\nb: 2\n")).toEqual([
      'Map keys must be unique: duplicate key "b" at line 4',
    ]);
  });

  it("normalizes quoted keys and ignores colons inside quotes", () => {
    expect(findYamlDuplicateKeys('a: 1\n"a": 2\n')).toEqual([
      'Map keys must be unique: duplicate key "a" at line 2',
    ]);
    expect(findYamlDuplicateKeys("'a': 1\na: 2\n")).toEqual([
      'Map keys must be unique: duplicate key "a" at line 2',
    ]);
    expect(
      findYamlDuplicateKeys(
        "url: \"https://example.com:8080\"\nother: 'x: y'\n",
      ),
    ).toEqual([]);
  });

  it("ignores comments outside quotes and reports YAML syntax errors", () => {
    expect(findYamlDuplicateKeys("a: 1 # a: 2\n# a: 3\nb: 2\n")).toEqual([]);
    const syntaxErrors = findYamlDuplicateKeys("a: [unclosed\n");
    expect(syntaxErrors.length).toBe(1);
    expect(syntaxErrors[0]).toContain("Invalid YAML:");
  });
});

describe("validateDuplicateKeys", () => {
  it("discovers .github/workflows/*.yml and .sbx/*.yaml via bun fmt", () => {
    const files = listConfigFiles(".");
    expect(files).toContain(".github/workflows/ci.yml");
    expect(files).toContain(".sbx/sbxenv.yaml");
    expect(files).toContain("tsconfig.json");
    expect(files).toContain("package.json");
  });

  it("includes the plugin manifests that the formatter ignores", async () => {
    expect(listConfigFiles(".")).toEqual(
      expect.arrayContaining([
        "plugin.json",
        ".claude-plugin/plugin.json",
        ".codex-plugin/plugin.json",
      ]),
    );

    const root = createTempRoot();
    writeFileSync(join(root, "bunfig.toml"), readFileSync("bunfig.toml"));
    writeFileSync(join(root, "plugin.json"), '{"k": 1, "k": 2}\n');
    const results = await validateDuplicateKeys(root);
    expect(results[0]?.valid).toBe(false);
  });

  it("reports duplicate keys across JSON, JSONC, and YAML files", async () => {
    const root = createTempRoot();
    mkdirSync(join(root, ".github", "workflows"), { recursive: true });
    mkdirSync(join(root, ".sbx"), { recursive: true });

    writeFileSync(join(root, "config.jsonc"), '{\n  "k": 1,\n  "k": 2,\n}\n');
    writeFileSync(
      join(root, ".github", "workflows", "ci.yml"),
      "name: CI\nname: Duplicate\n",
    );
    writeFileSync(join(root, ".sbx", "sbxenv.yaml"), "name: ok\n");

    const results = await validateDuplicateKeys(root);
    expect(results).toHaveLength(1);
    const result = results[0];
    expect(result?.valid).toBe(false);
    if (result && !result.valid) {
      expect(String(result.details)).toContain("config.jsonc:");
      expect(String(result.details)).toContain(".github/workflows/ci.yml:");
    }
  });

  it("passes when all config files have unique keys", async () => {
    const root = createTempRoot();
    writeFileSync(join(root, "a.json"), '{"x": 1}\n');
    writeFileSync(join(root, "b.yaml"), "y: 2\n");

    const results = await validateDuplicateKeys(root);
    expect(results).toEqual([
      { valid: true, name: "duplicate keys (2 files)" },
    ]);
  });
});

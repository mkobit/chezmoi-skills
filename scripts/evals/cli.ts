import { Command, CommanderError } from "commander";
import { loadCorpus } from "./corpus.ts";

interface ValidateCliOptions {
  evalsDir: string;
}

/**
 * Runs the eval CLI with the given argv and returns the process exit code.
 */
export const runCli = async (argv: string[]): Promise<number> => {
  let exitCode = 0;

  const program = new Command();
  program
    .name("chezmoi-evals")
    .description("Validate chezmoi skill evaluation corpus files")
    .exitOverride();

  program
    .command("validate")
    .description("Validate eval corpus JSON files against the schema")
    .option("--evals-dir <dir>", "Path to eval corpus directory", "tests/evals")
    .action(async (opts: ValidateCliOptions) => {
      try {
        const { cases, files } = await loadCorpus(opts.evalsDir);
        console.log(
          `Validated ${cases.length} case(s) across ${files.length} file(s).`,
        );
        exitCode = 0;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(message);
        exitCode = 2;
      }
    });

  try {
    await program.parseAsync(argv);
    return exitCode;
  } catch (error) {
    if (error instanceof CommanderError) {
      if (error.code === "commander.helpDisplayed") {
        return 0;
      }
      return 2;
    }
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
};

if (import.meta.main) {
  const code = await runCli(process.argv);
  process.exit(code);
}

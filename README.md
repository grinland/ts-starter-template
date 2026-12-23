# TypeScript starter

Use [the project prompt](PROMPT.md) to replace the sample. [AGENTS.md](AGENTS.md) explains what to optimize for.

Use the Node release in `.node-version` and the pnpm release in `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm run check
pnpm run start Ada
```

| Command            | Purpose                                                                              |
| ------------------ | ------------------------------------------------------------------------------------ |
| `pnpm run dev Ada` | Build and run the CLI                                                                |
| `pnpm run fmt`     | Format tracked project files                                                         |
| `pnpm run test`    | Build and run shuffled tests, including the compiled CLI                             |
| `pnpm run proof`   | Exercise the checks against valid and broken examples                                |
| `pnpm run check`   | Run required CI checks, including integration tests and 100 cases per property       |
| `pnpm run verify`  | Run the same checks with 1,000 cases per property, then mutation-test business logic |
| `pnpm run hunt`    | Print a placeholder for future continuous testing                                    |

To replay Vitest's shuffle and fast-check inputs, use the revision and seed from `evidence/check.json` or `evidence/verify.json` with the same command, e.g. `TEST_SEED=123 pnpm run verify`. Failures keep their logs and reports under `evidence/failures/<revision>-<seed>/`. Turn minimized counterexamples into regression tests.

`verify` runs Stryker on production TypeScript under `src/` except adapters and the entry point. A mutation score below 100% fails verification. Inspect surviving mutations in `evidence/mutation.json`. The compiled CLI tests cover the application boundary.

Each `src/<module>/index.ts` owns its public API. Only that file can re-export names, directly from its own implementations, e.g. `export { greet, type NameError } from "./greet.js"`. Keep I/O in `src/adapters`. Parse external inputs directly with Zod and propagate failures with neverthrow. Keep the environment schema and `.env.example` in sync.

For merge enforcement, require the `check` status on `main` and require up-to-date branches or a merge queue. A PR review note records the reasoning behind protected changes. Independent approval requires a GitHub ruleset.

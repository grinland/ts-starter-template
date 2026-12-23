# TypeScript starter

Use [the project prompt](PROMPT.md) to replace the sample. [AGENTS.md](AGENTS.md) explains what to optimize for.

Use the Node release in `.node-version` and the pnpm release in `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm run check
pnpm run start Ada
```

| Command            | Purpose                                                                |
| ------------------ | ---------------------------------------------------------------------- |
| `pnpm run dev Ada` | Build and run the CLI                                                  |
| `pnpm run fmt`     | Format tracked project files                                           |
| `pnpm run test`    | Build and run shuffled tests, including the compiled CLI               |
| `pnpm run proof`   | Exercise the checks against valid and broken examples                  |
| `pnpm run check`   | Run every check and record the revision, status and log in `evidence/` |

To replay Vitest's shuffle and fast-check inputs, check out the recorded revision and run `TEST_SEED=123 pnpm run check` with the seed from `evidence/check.json`. Failed checks keep the log and metadata under `evidence/failures/<revision>-<seed>/`. Turn minimized counterexamples into regression tests.

Each `src/<module>/index.ts` owns its public API. Only that file can re-export names, directly from its own implementations, e.g. `export { greet, type NameError } from "./greet.js"`. Keep I/O in `src/adapters`. Parse external inputs directly with Zod and propagate failures with neverthrow. Keep the environment schema and `.env.example` in sync.

For merge enforcement, require the `check` status on `main` and require up-to-date branches or a merge queue. A PR review note records the reasoning behind protected changes. Independent approval requires a GitHub ruleset.

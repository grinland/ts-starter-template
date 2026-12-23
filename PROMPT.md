# Start a TypeScript project

Build **[project]** in **[destination]**. The first user can **[action]** and observe **[outcome]**. Verify **[failure case]** too.

1. Start from `grinland/ts-starter-template`. Read AGENTS.md. Use pnpm only. Verify the untouched baseline with `pnpm install --frozen-lockfile` and `pnpm run check`.
2. Rename the package. Resolve the latest stable Node, pnpm, dependencies and actions. Pin exact releases and action SHAs, regenerate the lockfile and verify the upgrade separately. Report any incompatibility.

## Package layout

If the project will only need one package, drop Turborepo. Remove `turbo` with pnpm, delete `turbo.json` and replace Turbo calls in `package.json` and `tools/check.ts` with direct pnpm scripts. Keep the build before the CLI tests, run independent checks even after a failure, preserve nonzero exit codes and write the same evidence. Keep pnpm workspace settings and refresh the lockfile. Verify the single-package path with a frozen install and the full check.

Keep Turbo when multiple packages need coordinated builds or tests. When adding a second package, extend workspace discovery, builds and checks to both packages. Prove a violation in either package fails the root check.

Group business rules by capability in `src/<module>/`. Replace the example `src/domain/` with names that fit the project. Keep HTTP, database, filesystem and UI work in `src/adapters/`. Adapters call business modules. Business modules never call adapters.

## First working change

1. Replace the sample with the smallest working path. First demonstrate the missing behavior with a failing test. Exercise real boundaries. Parse inputs directly with Zod, use concrete types throughout and propagate typed failures.
2. Preserve the checks. Turn new constraints into executable checks with passing and failing examples. Keep each change on its own branch off main. Include a review note for protected changes.
3. Run `pnpm run fmt` and `pnpm run check`. Exercise the built application. Return the revision, before/after evidence, commands to reproduce, unresolved risks and any decision that needs me.

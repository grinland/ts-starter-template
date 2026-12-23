# Start a TypeScript project

Build **[project]** in **[destination]**. The first user can **[action]** and observe **[outcome]**. Verify **[failure case]** too.

1. Start from `grinland/ts-starter-template`. Read AGENTS.md. Use pnpm only. Verify the untouched baseline with `pnpm install --frozen-lockfile` and `pnpm run check`.
2. Rename the package. Resolve the latest stable Node, pnpm, dependencies and actions. Pin exact releases and action SHAs, regenerate the lockfile and verify the upgrade separately. Report any incompatibility.
3. Replace the sample with the smallest working path. First demonstrate the missing behavior with a failing test. Exercise real boundaries. Parse inputs directly with Zod, use concrete types throughout and propagate typed failures. Keep I/O in adapters.
4. Preserve the checks. Turn new constraints into executable checks with passing and failing examples. Keep each change on its own branch off main. Include a review note for protected changes.
5. Run `pnpm run fmt` and `pnpm run check`. Exercise the built application. Return the revision, before/after evidence, commands to reproduce, unresolved risks and any decision that needs me.

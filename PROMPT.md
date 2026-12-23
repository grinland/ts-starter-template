# Start a TypeScript project

Build **[project]** in **[destination]**. The first user can **[action]** and observe **[outcome]**. Verify **[failure case]** too.

## Choose the package layout

Unless the user has already chosen, ask before changing the layout.

> Should this repo have one package or multiple packages? If you're unsure, describe what you're building, what ships separately and what shares code. I can choose for you.

If the user describes the project instead of choosing, decide and explain why in one sentence. Default to one package. Split for independently deployed apps, separately published libraries or code shared by multiple apps. Keep features of one app as modules.

## Start from the template

1. Start from `grinland/ts-starter-template`. Read AGENTS.md. Use pnpm only. Verify the untouched baseline with `pnpm install --frozen-lockfile` and `pnpm run check`.
2. Rename the package. Resolve the latest stable Node, pnpm, dependencies and actions. Pin exact releases and action SHAs, regenerate the lockfile and verify the upgrade separately. Report any incompatibility.
3. Within each package, group business rules by capability in `src/<module>/`. Replace the example `src/domain/` with names that fit the project. Keep HTTP, database, filesystem and UI work in `src/adapters/`. Adapters call business modules. Business modules never call adapters.

### One package

Keep the root `src/`. Remove `turbo` with pnpm, delete `turbo.json` and replace Turbo calls in `package.json` and `tools/check.ts` with direct pnpm scripts. Keep the build before CLI tests, run independent checks even after a failure, preserve nonzero exits and write the same evidence. Preserve both `check` and `verify` and keep pnpm workspace settings.

### Multiple packages

Keep Turborepo. Set up only the packages the project needs.

- Use a private workspace root for shared tooling, strict configs and one lockfile. Register `apps/*` for deployables and `pkgs/*` for libraries in `pnpm-workspace.yaml`. Move the sample into its owning package. Give each package its own ESM manifest, `src/`, tests and TypeScript config extending the shared strict base.
- Require each package to declare its own dependencies. Use `workspace:*` for internal dependencies and exact versions for external ones. Apps and libraries may depend on libraries. Reject dependencies on apps, cycles and undeclared imports.
- Expose library entry points through `package.json` exports. Import across packages by package name. Reject private subpaths, relative paths and aliases that cross package boundaries. Keep the one-hop named re-export rule for public module indexes.
- Run shared checks once at the root. Require every package to typecheck, build and run tests. Use Turbo to build dependencies before consumers typecheck or build, and build each app before its integration tests. Fail on missing tasks or empty suites.
- Extend Oxlint, dependency-cruiser, Knip, Vitest, Stryker and `tools/` to cover every workspace. Check every manifest, TypeScript project, module boundary, environment schema and protected path. Keep root tooling covered. Fail if any source file escapes lint or typechecking.
- Use fixtures to prove a public package import works from a clean build and private imports, cycles and business logic importing adapters fail. In each package independently, introduce a type error and a dropped Result, confirm the root check catches both, then restore the code.

## Independent concurrent instances

Make one command start an isolated instance in any worktree. For services, let the OS assign available ports and emit machine-readable readiness information with the actual endpoints. Give each instance its own database or schema, storage and temporary directory. Clean up owned resources on shutdown or startup failure.

Test two instances running together with different inputs. For stateful apps, write distinct data to each, verify neither can see the other's data, stop one and verify the other still works. Always clean up both.

## Verify the layout and first working change

1. For either layout, refresh the lockfile, run `pnpm install --frozen-lockfile` and verify the same root `pnpm run check` locally and in CI.
2. Replace the sample with the smallest working path. First demonstrate the missing behavior with a failing test. Exercise real boundaries. Parse inputs directly with Zod, use concrete types throughout and propagate typed failures.
3. Preserve the checks. Turn new constraints into executable checks with passing and failing examples. Keep each change on its own branch off main. Include a review note for protected changes.
4. Run `pnpm run fmt`, `pnpm run check` and `pnpm run verify`. Exercise the built application. Return the revision, before/after evidence, commands to reproduce, unresolved risks and any decision that needs me.

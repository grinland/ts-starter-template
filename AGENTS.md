We value:

1. Strictness. Prefer hard constraints (types, linting, invariants, formal verification, DST) over prose or human sampling.
2. Simplicity. The fewest services, states, dependencies, nouns, and concepts.
3. Speed. Fast feedback for users and agents, quick response times, efficient CI and algorithms, etc. Speed is a feature.
4. Gall's Law. Proceed in simple, incremental steps and verify as you go.

# Engineering principles

1. Architecture is the strongest constraint. Follow the inverse pyramid. Eliminate mistakes through architecture first, then types, static analysis, runtime and formal verification, and finally prose. Reserve human judgement for what remains.
2. The codebase is memory. Every pattern we permit becomes an example future agents may follow. Leave behind only patterns worth repeating. Hide complexity behind narrow interfaces and delete what no longer earns its place.
3. Make failure explicit. Validate at the boundary, keep decisions independent of I/O and report success only when the work succeeded.
4. Treat speed as a feature. Keep the user path fast and the feedback loop short.
5. Follow Gall’s Law. Start with a working system. Change one thing at a time and verify each step.
6. Verification enables autonomy. An agent must be able to independently observe, reproduce and verify the consequences of its work. Build the tools that make this possible. Test the real user path and preserve the evidence.
7. Make improvement measurable. Give agents objective feedback, reproducible experiments and explicit invariants so they can discover and verify improvements independently.
8. Improve the environment. Make the right path easy. Every correction is an opportunity to eliminate a class of future mistakes. Verify that the improvement prevents the original failure without weakening the check.

## Judgement calls

Our goal is to move everything from this section into deterministic constraints.

- Model state machines explicitly. Encode valid states and transitions in types so impossible combinations cannot compile. Pass time, randomness and IDs into business logic as values.
- Keep public APIs small. Add a dependency, package, abstraction or service only for a demonstrated need. Avoid pass-through wrappers and measure performance on the user path. Prefer secure defaults even at a compatibility cost.
- Validate every external input and response with Zod before use. Derive concrete types from schemas. Wrap fallible I/O, propagate typed failures and verify what users see on failure. Never report a failed write as saved.
- Use names, types and tests to express intent. Choose named arguments when order is ambiguous. Document meaningful environment examples without secrets.
- The repo must always be ready for independent concurrent application instances. Each instance must start, run and stop without interfering with any other instance, including across Git worktrees.
- Give each filesystem or database test a unique temporary root. Close handles, stop servers and timers, reap child processes and restore globals, mocks and caches even on failure. Fix leaks exposed by shuffling.
- For bug fixes, prove the same regression test fails for the intended reason before the fix and passes afterward. Exercise real integrations. Add passing and failing examples for each new check.
- Keep one concern per branch and PR off main. Never widen a type or weaken a check, assertion or golden value to pass. In every affected PR, compare each removed or weakened assertion with its replacement, explain why and identify any lost coverage.
- Run `pnpm run fmt` and `pnpm run check`. Include acceptance criteria, tested revision, before/after evidence, reproduction steps and verification gaps in the PR. Explain and verify protected changes in the review note. Flag any decision that needs human input.

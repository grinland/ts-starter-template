# Learnings from https://poteto.fyi

I think Lauren is the closest match I've found to your philosophy of software engineering in the AI era.

[Georgios at Paradigm](https://www.paradigm.xyz/writing/swarms) is thinking about how to exploit effectively unlimited engineering capacity. Lauren is thinking about **how to build an engineering environment in which you can trust effectively unlimited engineering capacity.**

The latter is more immediately useful to us.

I went through the [field manual](https://poteto.fyi/en/), her [AI Engineer talk](https://www.youtube.com/watch?v=O_zcc6Xl12g), interviews with Matt Pocock and others, and the actual implementation of [pstack](https://github.com/cursor/plugins/tree/main/pstack). The field manual is an unofficial compilation, so I cross-checked its important recommendations against her talks and source code.

I also audited our starter against her recommendations and tested a few apparent weaknesses. No repository changes made.

# 1. The inverse pyramid

This is probably the most important thing to internalize.

Lauren's original formulation had four layers. Her subsequent AI Engineer presentation separated runtime and formal verification into their own layer. The field manual combines these into five. genui{"citation":{"refs":["turn475184568view0","turn282288804view0","turn926906776view0"]}}

| Priority | Layer | How we establish trust |
|---|---|---|
| 1 | Architecture | Make mistakes impossible to express |
| 2 | Static analysis | Automatically reject mistakes |
| 3 | Runtime and formal verification | Demonstrate that behavior satisfies requirements |
| 4 | Prose | Tell agents what requires judgement |
| 5 | Human review | Sample results and improve the system |

The widest part is at the top. That's where the majority of engineering effort should go.

**I think we've underappreciated the distinction between layers 1 and 2.** We've invested heavily in linting. Lauren would probably push us toward investing even more heavily in architecture.

For example:

| Problem | Prose | Lint | Architecture |
|---|---|---|---|
| Invalid state | Remember to validate state | Flag suspicious boolean combinations | Discriminated unions |
| Incorrect database access | Always check tenant permissions | Ban direct SQL imports | Database API requires a tenant-scoped capability |
| Forgotten event publication | Remember to publish after writes | Flag writes without events | Transaction automatically records events |
| Unhandled errors | Always handle errors | Reject dropped Results | API requires both success and failure continuations |
| Duplicate payments | Check for duplicates | Require idempotency keys | Payment operation is intrinsically idempotent |
| Incorrect authorization | Check permissions in every handler | Require authorization middleware | Handler receives an already-authorized resource |

Architecture is more powerful because the next agent doesn't even encounter the opportunity to make the mistake.

### A concrete example from our repo

I tested our sample greeting module.

The CLI correctly rejects an empty greeting.

But calling the public domain API directly with:

```ts
greet({ greeting: "", name: "Ada" })
```

returns:

```ts
Ok({ value: ", Ada!" })
```

The environment adapter validates the greeting. The business module accepts an arbitrary string.

If we introduce a second adapter, that adapter needs to independently remember the validation requirement.

A better architecture would give the domain ownership of a validated `Greeting` type, constructed through its schema.

This is a trivial example of an important distinction. Every existing test passes. Our mutation score is 100%. There's still a possible hole in the specification.

# 2. The trust ladder

The field manual synthesizes Lauren's progression into five stages. I think this is an excellent roadmap for us. genui{"citation":{"refs":["turn926906776view0","turn178757782view0"]}}

| Level | Capability | Our current position |
|---|---|---|
| 1 | One agent can independently verify its work | 🟡 Partially |
| 2 | Agents reliably understand intent | 🟡 Partially |
| 3 | Corrections permanently improve the environment | 🟢 Strong |
| 4 | Many agents work independently and autonomously | 🟡 Early |
| 5 | External feedback automatically drives engineering | ⚪ Future |

Interestingly, I think we're relatively advanced at level 3 while still having substantial gaps at levels 1 and 2.

## Level 1. Independent verification

Lauren describes spending her time manually interacting with Chrome DevTools on behalf of an agent. Once she automated that interaction, the agent could independently observe the consequences of its changes and iterate.

She considers verification the single most important capability in her toolkit. genui{"citation":{"ref":"turn178757782view0"}}

Our `pnpm run verify` is excellent for automated testing, but it doesn't yet address the entirety of what Lauren means by verification.

An agent working on a real application should independently be able to:

- Launch a working instance.
- Determine whether it's actually usable.
- Create realistic test data.
- Navigate the application.
- Exercise a particular feature.
- Observe internal and external side effects.
- Capture evidence.
- Diagnose failures.
- Reset the environment.
- Repeat.

This is where I'd invest next.

## Level 2. Intent alignment

Lauren's most popular prompt is essentially asking the agent to explain its understanding of the problem before beginning work.

Her argument is that as implementation becomes cheaper, communicating the correct objective becomes a larger proportion of the total problem. genui{"citation":{"ref":"turn348306740view0"}}

I'd change our initialization prompt to establish these things before substantial implementation:

- Who is the user?
- What are they trying to accomplish?
- What observable outcome constitutes success?
- What must never happen?
- Which existing behaviors must remain unchanged?
- What is explicitly out of scope?
- How can the agent independently determine whether it succeeded?

I'd have the agent restate its understanding and proceed automatically unless there's a consequential ambiguity.

We don't need another approval ceremony.

## Level 3. Permanent corrections

We're already doing this well. But Lauren's actual [`/correct` implementation](https://github.com/cursor/plugins/blob/main/pstack/skills/correct/SKILL.md) adds a useful ordering.

1. Eliminate the problem architecturally.
2. Eliminate it through types.
3. Reject it with a lint rule.
4. Catch it with a behavioral test.
5. Document it if judgement remains necessary.

She also requires proving the new safeguard against an actual historical mistake. genui{"citation":{"ref":"turn777597440view0"}}

I'd incorporate that ordering explicitly into our principles.

## Level 4. Independent autonomous agents

We just added concurrent application instance support. That's a prerequisite.

The next step is making the entire development environment independently reproducible.

An agent should be able to start from a clean checkout and obtain a fully functional development environment with one command. No preexisting databases, manually configured local services, shared credentials, global development state or occupied ports.

Lauren also emphasizes establishing an explicit contract before unattended work, including autonomous decision-making scope, acceptance criteria, stopping conditions and a record of consequential decisions. genui{"citation":{"refs":["turn519487818view0","turn893759788view0"]}}

I'd put that in a separate reusable prompt for long-running tasks. It doesn't belong in every repository's permanent instructions.

## Level 5. The outer loop

This is where things become particularly interesting for your projects.

Lauren distinguishes between the inner engineering loop and the outer loop that continually supplies updated information about what needs doing.

Her open-source Benny automation separates issue triage from reproducing confirmed bugs and preparing fixes. genui{"citation":{"refs":["turn207819416view0","turn348306740view0"]}}

For us, that might eventually look like:

```mermaid
flowchart TD
    A[Support, feedback and telemetry] --> B[Triage and deduplicate]
    B --> C[Reproduce independently]
    C --> D[Fix and verify]
    D --> E[Release and observe]
    E --> A
```

Every stage can reject the work or escalate an unresolved question.

A particularly powerful idea is to process issues in batches. If 15 users report superficially different problems that originate from one underlying architectural mistake, an agent with visibility into all 15 can address the cause once.

I'd defer building this until we have a functioning product and real users.

# 3. The most valuable ideas from pstack

I wouldn't install all of pstack into our template. I'd extract the ideas that deserve to become permanent repository capabilities.

## A. The codebase is the agent's memory

This might be my favorite of Lauren's observations.

Agents copy existing patterns. Every workaround, unnecessary abstraction, obsolete API and inconsistent convention becomes potential training material for the next change.

Her `/correct` implementation explicitly assumes that an agent sees only a subset of files and imitates the nearest example. genui{"citation":{"ref":"turn777597440view0"}}

This has several implications.

- Delete deprecated APIs as soon as their callers have migrated.
- Avoid maintaining two ways to accomplish the same thing.
- Treat existing bad patterns as recurring liabilities.
- Make canonical implementations easy to discover.
- Fix architectural mistakes even when the immediate bug has a smaller workaround.

There's a subtle tension here with Gall's Law.

**The smallest independently verifiable change isn't necessarily the smallest diff.**

I'd preserve Gall's Law while explicitly discouraging incremental work that leaves permanently inferior architecture behind.

## B. Encode context in directory structure

Lauren's team built Dune, an internal framework for Electron applications. Much of its value comes from conventions and restrictions.

For example, renderer and main-thread code live in separate directories with forbidden imports between them. React's `useEffect` is restricted to framework-level code.

In her tibo.dog game project, performance-sensitive files use a `.hot.ts` suffix, allowing specialized lint rules to prohibit allocations. genui{"citation":{"refs":["turn282288804view0","turn475184568view0"]}}

We already have the beginnings of this with `src/adapters/`.

I'd extend this approach as projects require it.

| Location | Mechanically enforced meaning |
|---|---|
| `src/<module>/` | Business logic, deterministic, no external I/O |
| `src/adapters/` | External interactions and validation |
| `*.test.ts` | Test-specific permissions and cleanup requirements |
| `*.hot.ts` | Performance-sensitive code with restricted allocations |
| `*.server.ts` | Cannot enter client bundles |
| `*.client.ts` | Cannot access server infrastructure |
| `*.migration.ts` | Restricted database operations and migration checks |

I would only introduce each convention when an actual project needs it.

## C. Build APIs that require less judgement

One of Lauren's strongest observations is that APIs requiring subtle judgement to use correctly are particularly problematic for agents.

Rather than expecting every agent to understand every nuance of React effects, her team restricted their use and provided higher-level APIs. genui{"citation":{"ref":"turn282288804view0"}}

For your projects, consider this:

```ts
await db.updateRegistration(...)
await payments.charge(...)
await emails.sendConfirmation(...)
```

Every caller has to understand ordering, transactionality, retries, authorization and failure handling.

Instead, expose something like:

```ts
await registrations.confirm(...)
```

The module owns the entire operation, including the failure semantics.

This reinforces your preference for deep modules. I'd add another criterion for judging whether a module is sufficiently deep:

> How much domain knowledge does a caller need to use this API correctly?

## D. Lint errors should teach the correct solution

A surprisingly important detail. Lauren emphasizes making diagnostics direct the agent toward the underlying fix so it doesn't find a superficial workaround. genui{"citation":{"ref":"turn282288804view0"}}

Our custom checks currently produce messages including:

- `unapproved dependency`
- `return a typed failure`
- `use static imports`
- `Handle or return this Result.`

I'd improve them.

| Current | Proposed |
|---|---|
| Unapproved dependency | Business modules cannot access Node APIs. Move this operation into `src/adapters/` and pass its result into the module. |
| Handle or return this Result | Propagate the Result with `return` or `.andThen()`, or handle both outcomes with `.match()`. |
| No unknown | Parse external input directly with a concrete Zod schema before assigning it to a variable. |
| No restricted globals | Read time in an adapter and pass the timestamp into this function. |

This effectively injects instructions into the agent's context precisely when they're relevant.

It costs nothing on successful runs.

## E. Verification feature maps

This is a major missing component.

Lauren's [verification skill](https://github.com/cursor/plugins/blob/main/pstack/skills/create-verification-skill/SKILL.md) creates a map of the application's features from the user's perspective, including how to reach them, exercise them, observe outcomes and handle prerequisites.

She also has a separate maintenance process that checks the map against both source code and a running application. genui{"citation":{"refs":["turn355531284view0","turn616374230view0"]}}

I'd adapt this to our preference for executable constraints by making the feature map itself executable.

Imagine:

```text
tests/
  journeys/
    create-event.test.ts
    register-for-event.test.ts
    cancel-registration.test.ts
    issue-refund.test.ts
    publish-schedule.test.ts
```

Each journey would define:

- User role.
- Preconditions.
- User actions.
- Expected visible outcome.
- Expected persisted state.
- Relevant failure paths.

Then provide commands like:

```sh
pnpm run journeys
pnpm run journey register-for-event
pnpm run journey register-for-event --evidence
```

Generate a human-readable feature inventory from those executable definitions.

For your projects, this could eventually double as product documentation, onboarding material, a parity tracker and a regression suite.

## F. Formal verification as a tool for understanding intent

Lauren uses TLA+ for complicated state machines and distributed behavior, Lean for certain algorithmic properties and property-based testing for user interfaces.

Her `/statechart` tooling also makes formal models understandable visually. genui{"citation":{"refs":["turn282288804view0","turn250310098view0"]}}

The interesting application for me is making product decisions explicit before implementation.

For instance, consider:

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Confirmed: Payment succeeds
    Pending --> Cancelled: User cancels
    Cancelled --> RefundPending: Late payment succeeds
    Confirmed --> RefundPending: Refund requested
    RefundPending --> Refunded: Refund succeeds
    RefundPending --> RefundPending: Retry
```

Suddenly we have explicit questions:

- Can a registration be cancelled while payment is pending?
- What happens when a payment arrives after cancellation?
- When does capacity become available again?
- Can a refund fail permanently?

These are product questions that TypeScript alone cannot answer.

I'd use formal methods selectively for:

- Payment and refund correctness.
- Registration capacity under concurrency.
- Authorization and permission transitions.
- Tournament advancement.
- Scheduling constraints.

A particularly good requirement from her formal verification tooling is that every counterexample found in a model should be replayed against the actual implementation. The agent must also identify the assumptions and bounds of its proof. genui{"citation":{"refs":["turn468767412view0","turn250310098view0"]}}

## G. Evaluate the instructions themselves

This is one area where Lauren goes considerably further than we have.

She suggests experimentally evaluating whether agent-facing prose improves outcomes. Her evaluation playbook uses controlled comparisons, isolated environments, predefined grading criteria and blinded evaluation. genui{"citation":{"refs":["turn290700099view0","turn475184568view0"]}}

We could do this with our own template.

Give fresh agents identical tasks under three conditions:

| Experiment | Instructions |
|---|---|
| A | Current `AGENTS.md` |
| B | Only your original four values and judgement calls |
| C | Only your original four values |

Keep all deterministic constraints identical.

Give each agent representative tasks:

1. Add a new business module.
2. Integrate a third-party API.
3. Fix a bug affecting persisted state.
4. Add a feature with multiple valid state transitions.
5. Introduce a second package.

Measure:

- Acceptance tests passed.
- Hidden regression tests passed.
- Number of attempts to weaken constraints.
- Unnecessary dependencies introduced.
- Architectural violations.
- Time and tokens consumed.
- Human interventions required.

I'd be very interested in seeing whether our additional engineering principles actually improve agent performance.

My prediction is that some of them don't. We should find out empirically.

# 4. What I discovered about our existing starter

I tested the current [repository](https://github.com/grinland/ts-starter-template) at revision `31d7a8c`.

These are the most important weaknesses I found.

### 1. Some constraints are too shallow

As mentioned above, a second adapter can supply an invalid greeting to the domain.

I'd audit which invariants depend on callers remembering to validate inputs and which are actually represented by the public types.

### 2. Some constraints are too broad

I passed this expression to our custom policy checker:

```ts
calculator.parse(expression)
```

It rejected it with:

```text
use a concrete schema and safeParse
```

The rule intended to prohibit unsafe Zod parsing currently matches unrelated methods named `parse`.

This is a good example of the danger of maximizing constraints without maximizing their precision.

I'd make these rules type-aware where necessary and systematically test both false positives and false negatives.

### 3. Our protected-change mechanism is mostly ceremonial

I confirmed that this PR body satisfies our review-note requirement even when changing CI itself:

```text
Review note: ok
```

Additionally, the candidate branch supplies the checker that evaluates the proposed changes, and GitHub currently reports `main` as unprotected.

An agent can modify the very mechanism responsible for enforcing its behavior.

I'd address this before granting more autonomy:

- Protect `main`.
- Require successful checks on the merge candidate.
- Independently verify changes to enforcement infrastructure.
- Run existing safeguard fixtures against proposed changes using a trusted baseline.
- Require human approval for intentional weakening of protections.

Human attention is particularly valuable here because these changes affect every future agent.

### 4. Our evidence collection is incomplete

Our evidence JSON currently records:

- Revision.
- Dirty working-tree flag.
- Duration.
- Exit code.
- Seed.
- Requested tasks.
- Verification profile.
- Property test budget.

It doesn't structurally capture:

- Individual task outcomes and durations.
- Which specific user journeys were exercised.
- The observed application outputs.
- Before-and-after comparisons.
- Whether the regression test actually failed before the fix.
- Whether the candidate changed its own verification criteria.

We have logs, but I want machine-readable evidence that an independent system can evaluate.

**Evidence should itself have a schema.**

### 5. We haven't tested our template as a product

This might be the most interesting discovery.

The starter's primary purpose is to initialize other repositories. Yet our CI tests the starter in its current configuration.

Our prompt tells agents to remove Turbo for single-package projects and restructure the repository for multiple packages.

Neither transformation is currently exercised by CI.

We're testing the template's example application more thoroughly than the template's actual purpose.

I would add two disposable end-to-end fixtures:

| Fixture | What it proves |
|---|---|
| Single-package initialization | Turbo removal, direct pnpm scripts, preserved enforcement and working verification |
| Multi-package initialization | Workspace discovery, cross-package boundaries, build ordering, complete constraint coverage |

This is also a good argument for eventually converting the mechanically repeatable portions of `PROMPT.md` into an initialization script.

The agent makes the architectural decision. Deterministic code performs the transformation.

# 5. The gardener

Lauren has a recurring concept of a gardener agent that periodically inspects the codebase for patterns that are beginning to propagate. genui{"citation":{"ref":"turn475184568view0"}}

I think this is worth adopting almost wholesale.

I'd create a periodic, initially read-only engineering audit that examines:

- Recent commits and reverts.
- Recurring human corrections.
- Duplicate implementations.
- Newly introduced abstractions.
- Workarounds.
- Lint suppressions.
- Dependency growth.
- Weakened assertions.
- Flaky tests.
- Architecture drift.
- Repeated agent failures.
- Deteriorating performance.

For each recurring issue, it should determine:

1. What mistake keeps happening?
2. What evidence establishes that?
3. Can we eliminate it architecturally?
4. Can we prevent it with types?
5. Can we enforce it through linting or testing?
6. What judgement remains necessary?
7. How can we prove the proposed safeguard works?

I'd have it produce small, independent engineering proposals. Once that process demonstrates good judgement, it could start implementing the straightforward ones.

This is also how I'd reconcile your preference for hard constraints over human sampling with Lauren's approach.

**Sample the effectiveness of the system. Automate the inspection of individual changes.**

# 6. What I would change in our template

In priority order:

| Priority | Change | Where |
|---|---|---|
| 1 | Explicitly establish the inverse pyramid as the order of preference for enforcement | `AGENTS.md` |
| 2 | Test initialization of both single-package and multi-package projects | CI, `tools/` |
| 3 | Make protected changes independently verifiable | GitHub rules, CI |
| 4 | Make every custom diagnostic explain the correct fix | Lint, `tools/` |
| 5 | Audit existing checks for false positives and false negatives | Fixtures |
| 6 | Capture structured, independently verifiable evidence | `tools/check.ts` |
| 7 | Require an executable application verification interface | `PROMPT.md` |
| 8 | Require an executable feature map for nontrivial applications | `PROMPT.md` |
| 9 | Require explicit intent, acceptance criteria and non-goals for substantial tasks | `PROMPT.md` |
| 10 | Provide a reusable autonomous-work contract | Separate prompt |
| 11 | Periodically audit recurring mistakes and architectural drift | Gardener automation |
| 12 | Evaluate the effectiveness of `AGENTS.md` itself | Separate experiment |

For project-specific implementation, I'd defer formal verification, browser automation, continuous simulation and automated issue ingestion until we have a meaningful application to exercise them against.

# 7. What I wouldn't adopt

- **Installing all of pstack.** I'd prefer small, executable, repository-owned tools that work with any agent.
- **Adding all 24 of her principles to `AGENTS.md`.** Many overlap with ours. Test whether the remaining ones improve outcomes.
- **Optimizing for PR volume.** Optimize for verified improvements per unit of human attention.
- **Using agents to review everything other agents write.** Prefer empirical verification and independent executable checks.
- **Automatically merging everything.** Earn that capability separately for each class of change.
- **Introducing a large agent orchestration system.** We still have substantial work to do on the environment.

# 8. The philosophical changes I'd make

I'd keep your original four values exactly as written.

I'd distill the additional lessons from Lauren into these principles:

> **Architecture is the strongest constraint.** Eliminate mistakes through architecture first, then types, static analysis, runtime verification and finally prose. Reserve human judgement for what remains.
>
> **The codebase is memory.** Every pattern we permit becomes an example future agents may follow. Leave behind only patterns worth repeating.
>
> **Verification enables autonomy.** An agent must be able to independently observe, reproduce and verify the consequences of its work. Build the tools that make this possible.
>
> **Improve the environment.** Every correction is an opportunity to eliminate a class of future mistakes. Verify that the improvement prevents the original failure.

I'd integrate these into the existing principles rather than simply appending four more.

---

My biggest change of mind after reading Lauren's work is that **our starter should be evaluated by how well an unfamiliar agent performs inside it.**

Right now, we're evaluating whether the code passes our checks. That's necessary.

The higher-level test is whether we can give a fresh agent an ambiguous but realistic engineering task, leave it alone, and reliably get back a correct, simple, independently verified implementation that we would be happy for every subsequent agent to imitate.

# Engineering principles

1. Make the right path easy. Encode invariants in types and executable checks. When a correction recurs, teach the repository to catch it.
2. Keep the system small. Minimize concepts, states, dependencies and services. Hide complexity behind narrow interfaces. Delete what no longer earns its place.
3. Make failure explicit. Validate at the boundary, keep decisions independent of I/O and report success only when the work succeeded.
4. Treat speed as a feature. Keep the user path fast and the feedback loop short.
5. Follow Gall’s Law. Start with a working system. Change one thing at a time and verify each step.
6. Make correctness independently verifiable. Reproduce failures, test the real user path and preserve the evidence. Fix the cause without weakening the check.

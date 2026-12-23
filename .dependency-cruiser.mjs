const rules = {
  forbidden: [
    {
      from: {},
      name: "no-cycles",
      severity: "error",
      to: { circular: true },
    },
    {
      from: {},
      name: "resolve-imports",
      severity: "error",
      to: { couldNotResolve: true },
    },
    {
      from: { path: "^src/([^/]+)/" },
      name: "public-api-only",
      severity: "error",
      to: { path: "^src/[^/]+/", pathNot: ["^src/$1/", "^src/[^/]+/index[.]ts$"] },
    },
    {
      from: { pathNot: "^src/[^/]+/" },
      name: "enter-through-public-api",
      severity: "error",
      to: { path: "^src/[^/]+/", pathNot: "^src/[^/]+/index[.]ts$" },
    },
    {
      from: { path: "^src/", pathNot: ["^src/adapters/", "^src/main[.]ts$", "[.]test[.]ts$"] },
      name: "isolate-effects",
      severity: "error",
      to: { path: "^(?:src/adapters/|src/main[.]ts$)" },
    },
    {
      from: { path: "^src/", pathNot: ["^src/adapters/", "[.]test[.]ts$"] },
      name: "node-at-the-edge",
      severity: "error",
      to: { dependencyTypes: ["core"] },
    },
    {
      from: { path: "^src/", pathNot: "[.]test[.]ts$" },
      name: "source-only",
      severity: "error",
      to: { path: "^(?:tests/|tools/|dist/|vitest[.])|[.]test[.]ts$" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    enhancedResolveOptions: {
      conditionNames: ["import", "node", "default"],
      exportsFields: ["exports"],
    },
    tsPreCompilationDeps: true,
  },
};

export default rules;

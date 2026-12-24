const rules = {
  forbidden: [
    {
      comment: "Break the cycle by passing data into one module or extracting the shared logic.",
      from: {},
      name: "no-cycles",
      severity: "error",
      to: { circular: true },
    },
    {
      comment:
        "Check the file name, extension and declared dependencies. Use .js for emitted Node imports.",
      from: {},
      name: "resolve-imports",
      severity: "error",
      to: { couldNotResolve: true },
    },
    {
      comment:
        "Import through the other module’s index.js. Expose missing names in its public index.ts.",
      from: { path: "^src/([^/]+)/" },
      name: "public-api-only",
      severity: "error",
      to: { path: "^src/[^/]+/", pathNot: ["^src/$1/", "^src/[^/]+/index[.]ts$"] },
    },
    {
      comment: "Import through the module’s index.js. Keep its implementation files private.",
      from: { pathNot: "^src/[^/]+/" },
      name: "enter-through-public-api",
      severity: "error",
      to: { path: "^src/[^/]+/", pathNot: "^src/[^/]+/index[.]ts$" },
    },
    {
      comment: "Move I/O to src/adapters and pass the result into the domain from src/main.ts.",
      from: { path: "^src/", pathNot: ["^src/adapters/", "^src/main[.]ts$", "[.]test[.]ts$"] },
      name: "isolate-effects",
      severity: "error",
      to: { path: "^(?:src/adapters/|src/main[.]ts$)" },
    },
    {
      comment:
        "Move the Node import and its I/O to src/adapters. Pass the resulting data into the domain.",
      from: { path: "^src/", pathNot: ["^src/adapters/", "[.]test[.]ts$"] },
      name: "node-at-the-edge",
      severity: "error",
      to: { dependencyTypes: ["core"] },
    },
    {
      comment:
        "Keep runtime code in src. Import it from tests and tools, and build dist from source.",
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

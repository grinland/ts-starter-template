import { reviewRequired } from "./review.ts";
import { strictEqual } from "node:assert/strict";
import { test } from "node:test";

await test("ordinary changes need no note", () => {
  strictEqual(reviewRequired(["README.md", "src/author/index.ts"], ""), false);
});

await test("a concrete note covers mixed changes", () => {
  const body = "## Evidence\r\n\r\nReview note: Changed a limit and checked both sides.\r\n";
  strictEqual(reviewRequired(["src/page.ts", "src/money/index.ts"], body), false);
});

await test("protected files reject empty notes and placeholders", () => {
  for (const path of [
    ".github/workflows/ci.yml",
    ".oxlintrc.json",
    "tools/review.ts",
    "pnpm-lock.yaml",
    "package.json",
    "src/auth/index.ts",
    "src/charge-payment.ts",
    "src/money.ts",
    "src/core.test.ts",
    "src/goldens/value.txt",
    "src/__snapshots__/data.snap",
  ]) {
    for (const body of [
      "",
      "Review note:  \n## Other",
      "Review note: N/A",
      "Review note: OK",
      "Review note: TBD.",
    ]) {
      strictEqual(reviewRequired(["README.md", path], body), true, path);
    }
  }
});

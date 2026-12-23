import { type Result, err, ok } from "neverthrow";
import { z } from "zod";

const environment = z.object({
  GREETING: z.string().trim().min(1).default("Hello"),
});

type Environment = z.infer<typeof environment>;
export type EnvironmentError = { readonly kind: "invalid-environment" };

export function readEnvironment(): Result<Environment, EnvironmentError> {
  const parsed = environment.safeParse(process.env);
  if (!parsed.success) {
    return err({ kind: "invalid-environment" });
  }
  return ok(parsed.data);
}

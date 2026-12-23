import { type Result, err, ok } from "neverthrow";
import { z } from "zod";

const recipient = z.string().trim().min(1);

export type NameError = { readonly kind: "invalid-name" };

export function greet({
  greeting,
  name,
}: {
  readonly greeting: string;
  readonly name: string;
}): Result<string, NameError> {
  const parsed = recipient.safeParse(name);
  if (!parsed.success) {
    return err({ kind: "invalid-name" });
  }
  return ok(`${greeting}, ${parsed.data}!`);
}

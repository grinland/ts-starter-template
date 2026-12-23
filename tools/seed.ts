import { env, exit, stderr } from "node:process";
import { randomInt } from "node:crypto";
import { z } from "zod";

const seedLimit = 2_147_483_648;
const schema = z.object({
  TEST_SEED: z
    .string()
    .regex(/^\d+$/u)
    .transform(Number)
    .pipe(z.int().nonnegative().lt(seedLimit))
    .optional(),
});
const parsed = schema.safeParse(env);
if (!parsed.success) {
  stderr.write(`TEST_SEED must be an integer from 0 to ${seedLimit - 1}.\n`);
  exit(1);
}
export const seed = parsed.data.TEST_SEED ?? randomInt(seedLimit);

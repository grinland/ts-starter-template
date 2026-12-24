import { env, exit, stderr } from "node:process";
import { randomInt } from "node:crypto";
import { z } from "zod";

const seedLimit = 2_147_483_648;
const schema = z.object({
  TEST_PROFILE: z.enum(["check", "verify"]).default("check"),
  TEST_SEED: z
    .string()
    .regex(/^\d+$/u)
    .transform(Number)
    .pipe(z.int().nonnegative().lt(seedLimit))
    .optional(),
});
const parsed = schema.safeParse(env);
if (!parsed.success) {
  stderr.write(
    `${z.prettifyError(parsed.error)}\nSet TEST_SEED to an integer from 0 to ${seedLimit - 1} or omit it for a random seed. Set TEST_PROFILE to check or verify.\n`,
  );
  exit(1);
}
const seed = parsed.data.TEST_SEED ?? randomInt(seedLimit);
const profile = parsed.data.TEST_PROFILE;
const propertyRuns = { check: 100, verify: 1000 };

export { profile, propertyRuns, seed };

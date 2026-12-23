import { type EnvironmentError, readEnvironment } from "./env.js";
import { type NameError, greet } from "../domain/index.js";

function describeError(error: EnvironmentError | NameError): string {
  switch (error.kind) {
    case "invalid-environment":
      return "GREETING must not be blank";
    case "invalid-name":
      return "Usage: greet <name>";
    default: {
      const _exhaustive: never = error;
      return _exhaustive;
    }
  }
}

export function run(): void {
  const name = process.argv.slice(2).join(" ");
  readEnvironment()
    .andThen(({ GREETING: greeting }) => greet({ greeting, name }))
    .match(
      (message) => {
        process.stdout.write(`${message}\n`);
      },
      (failure) => {
        process.exitCode = 1;
        process.stderr.write(`${describeError(failure)}\n`);
      },
    );
}

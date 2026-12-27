import { validateDisposableDatabaseTarget } from "./lib/test-db-target.mjs";
const base = validateDisposableDatabaseTarget(process.argv[2], process.argv[3]);
if (!base) {
  console.error("Refusing non-local or non-disposable database reset.");
  process.exitCode = 1;
}

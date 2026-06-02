import { ZodError } from "zod";

/** Avoid Node 25 inspect crashes when logging ZodError via console.error(err). */
export function logFatal(err: unknown): void {
  if (err instanceof ZodError) {
    const lines = err.issues.map(
      (i) => `  ${i.path.join(".") || "(root)"}: ${i.message}`,
    );
    console.error(`Invalid environment:\n${lines.join("\n")}`);
    return;
  }
  if (err instanceof Error) {
    console.error(err.message);
    if (err.stack) console.error(err.stack);
    return;
  }
  console.error(String(err));
}

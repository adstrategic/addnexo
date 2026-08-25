import { Prisma } from "@repo/db";

/**
 * Retries an operation that lost a race on a unique constraint.
 *
 * Document numbers across this project are allocated with
 * `findFirst({ orderBy: { …: "desc" } }) + 1` inside the transaction, which is a
 * read-modify-write race: under concurrency the loser gets a P2002 and simply
 * needs to try again with the number the winner did not take. A real DB sequence
 * is the correct long-term fix, but it is a schema-wide change.
 *
 * Only worth applying to cheap transactions. Retrying an expensive one (the
 * payable invoice replays every later exit of every product it touches) costs
 * more than failing, so those catch P2002 themselves and surface a ConflictError.
 */
export async function withUniqueRetry<T>(
  fn: () => Promise<T>,
  attempts = 3,
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      const isUniqueViolation =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002";

      if (!isUniqueViolation) throw error;
      lastError = error;
    }
  }

  throw lastError;
}

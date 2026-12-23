/**
 * Waits for `work`, but no longer than `timeoutMs`. On time-out `abort` cuts
 * the connection, which is what stops the work itself.
 */
export async function withDeadline<T>(work: Promise<T>, timeoutMs: number, abort: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`The database did not answer within ${Math.ceil(timeoutMs / 1000)} s.`));
      abort();
    }, timeoutMs);
  });
  // Cutting the connection fails `work` too, after nobody listens to it.
  work.catch(() => undefined);
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** The deadline passed before the work settled. */
export class DeadlinePassed extends Error {
  constructor() {
    super("deadline passed");
  }
}

/**
 * Settles as `work` does, unless `deadline` (milliseconds since 1970) passes first; then it rejects
 * with DeadlinePassed. Work that succeeds after the deadline still holds what it made, such as an
 * open camera, so its value goes to `late` to be released.
 */
export function beforeDeadline<T>(work: Promise<T>, deadline: number, late?: (value: T) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let over = false;
    const timer = setTimeout(
      () => {
        over = true;
        reject(new DeadlinePassed());
      },
      Math.max(0, deadline - Date.now()),
    );
    work.then(
      (value) => {
        if (over) late?.(value);
        else {
          clearTimeout(timer);
          resolve(value);
        }
      },
      (error: unknown) => {
        if (!over) {
          clearTimeout(timer);
          reject(error);
        }
      },
    );
  });
}

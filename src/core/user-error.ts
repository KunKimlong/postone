/** A mistake the creator can understand. The key is in messages/*.json under "problems". */
export class UserError extends Error {
  constructor(
    readonly status: number,
    readonly key: string,
    readonly values?: Record<string, string | number>,
    readonly more?: Record<string, unknown>,
  ) {
    super(key);
  }
}

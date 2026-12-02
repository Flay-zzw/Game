export class RuleError extends Error {}

export function ensure(condition, message) {
  if (!condition) throw new RuleError(message);
}

/** Whether two plain values say the same, however their keys are ordered. */
export function equalValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right))
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((item, index) => equalValue(item, right[index]))
    );
  if (left && right && typeof left === 'object' && typeof right === 'object') {
    const leftKeys = Object.keys(left),
      rightKeys = Object.keys(right);
    return (
      leftKeys.length === rightKeys.length &&
      leftKeys.every(
        key =>
          Object.hasOwn(right, key) &&
          equalValue((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]),
      )
    );
  }
  return false;
}

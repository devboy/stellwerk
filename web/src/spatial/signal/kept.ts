/** Finds something anew only when what it is found from has changed. */
export function kept<Value>() {
  let from: string | undefined, value: Value;
  return (input: unknown, find: () => Value): Value => {
    const now = JSON.stringify(input);
    if (now !== from) {
      value = find();
      from = now;
    }
    return value;
  };
}

/** What only a backend that keeps the data in this browser has: it can be lost, so it says how safe it is. */
export type Keeping = {
  /** Whether the browser has promised to keep the data, and whether its space is nearly used up. */
  condition(): Promise<{ kept: boolean; nearlyFull: boolean }>;
  /** Asks the browser to keep the data for good. Ask when the user has made something worth keeping. */
  ask(): Promise<boolean>;
};

/** Space is nearly used up if less than a tenth, or than this much, is left. */
const LITTLE = 100 * 1024 * 1024;

export function browserKeeping(storage: StorageManager | undefined = navigator.storage): Keeping {
  return {
    async condition() {
      const [kept, { usage = 0, quota = 0 } = {}] = await Promise.all([
        storage?.persisted?.() ?? false,
        storage?.estimate?.() ?? {},
      ]);
      return { kept, nearlyFull: quota > 0 && quota - usage < Math.max(LITTLE, quota / 10) };
    },
    ask: async () => (await storage?.persist?.()) ?? false,
  };
}

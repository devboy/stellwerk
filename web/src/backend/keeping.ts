/** How safe what this browser keeps is. */
export type Condition = {
  /** The browser has promised to keep it. */ kept: boolean;
  /** Its space is nearly used up. */ nearlyFull: boolean;
  /** It is deleted after some days in which the site was not visited. */ forgets: boolean;
};

/** What only a backend that keeps the data in this browser has: it can be lost, so it says how safe it is. */
export type Keeping = {
  condition(): Promise<Condition>;
  /** Whether asking may put a question to the user, so that it has to follow something they pressed. */
  asksAloud: boolean;
  /** Asks the browser to keep the data for good. */
  ask(): Promise<boolean>;
};

/**
 * Where the browsers differ. WebKit deletes what a page keeps after seven days of use without a visit, unless it has
 * promised otherwise (webkit.org/tracking-prevention). WebKit and Chromium answer the request to keep it by themselves.
 */
const thisBrowser = () => {
  const webkit = 'GestureEvent' in globalThis;
  return { deletesUnvisited: webkit, asksAloud: !webkit && !('userAgentData' in (globalThis.navigator ?? {})) };
};

/** Space is nearly used up if less than a tenth, or than this much, is left. */
const LITTLE = 100 * 1024 * 1024;

export function browserKeeping(
  storage: StorageManager | undefined = navigator.storage,
  { deletesUnvisited, asksAloud } = thisBrowser(),
): Keeping {
  return {
    asksAloud,
    async condition() {
      const [kept, { usage = 0, quota = 0 } = {}] = await Promise.all([
        storage?.persisted?.() ?? false,
        storage?.estimate?.() ?? {},
      ]);
      return {
        kept,
        nearlyFull: quota > 0 && quota - usage < Math.max(LITTLE, quota / 10),
        forgets: deletesUnvisited && !kept,
      };
    },
    ask: async () => (await storage?.persist?.()) ?? false,
  };
}

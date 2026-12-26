/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Set for a build that browser tests drive: the studio then answers on `window.__stellwerkTest`. */
  readonly VITE_TEST_HOOKS?: string;
}

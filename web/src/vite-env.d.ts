/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Set for a build that browser tests drive: the studio then answers on `window.__stellwerkTest`. */
  readonly VITE_TEST_HOOKS?: string;
  /** Set for a build that offers to connect a coding agent; the development server always does. */
  readonly VITE_AGENT?: string;
  /** Other ports for the agent bridges, comma-separated; only with VITE_TEST_HOOKS. */
  readonly VITE_AGENT_PORTS?: string;
  /** A bridge package on this computer, for a build that is served here; without it the released one is offered. */
  readonly VITE_AGENT_BRIDGE_FILE?: string;
}

/** Who may open the WebSocket. Browsers set both headers themselves, so a web page cannot forge them. */
import { AGENT_PATH } from '../src/agent/wire/protocol.ts';

export type Upgrade = { url?: string | undefined; host?: string | undefined; origin?: string | undefined };

export function mayUpgrade({ url, host, origin }: Upgrade, port: number, origins: readonly string[]) {
  // Any other host name, even one that resolves here, is DNS rebinding.
  return url === AGENT_PATH && host === `127.0.0.1:${port}` && origin !== undefined && origins.includes(origin);
}

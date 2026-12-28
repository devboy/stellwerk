/** A loopback port: nothing but the WebSocket upgrade of one allowed page at a time. */
import { createServer } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { MAX_FRAME_BYTES, MAX_UNPAIRED_FRAME_BYTES } from '../src/agent/wire/protocol.ts';
import type { Channel, ChannelEvents, Listener, OpenListener } from './channel.ts';
import type { Clock } from './clock.ts';
import { mayUpgrade } from './upgrade.ts';

/** How long a page gets to answer a goodbye before its connection is dropped. */
const CLOSING_MS = 500;

const refuse = (socket: Duplex) =>
  socket.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');

function channelOf(clock: Clock, socket: WebSocket, freed: () => void): Channel {
  let to: ChannelEvents | undefined;
  /** Once a goodbye is sent, the next page need not wait for this one to answer it. */
  const giveUp = () => {
    freed();
    clock.after(CLOSING_MS, () => socket.terminate());
  };
  socket.on('message', (data, binary) => {
    // Frames still in flight after a goodbye are of no interest.
    if (socket.readyState !== socket.OPEN) return;
    if (!binary) return to?.frame(String(data));
    socket.close(1003);
    giveUp();
  });
  socket.on('close', () => to?.closed());
  // Too large or broken frames: ws has sent its goodbye by now, and `close` follows when the other side lets it.
  socket.on('error', giveUp);
  return {
    send: frame => socket.send(frame),
    close: () => {
      socket.close(1000);
      giveUp();
    },
    listen: listener => void (to = listener),
    // `ws` has one limit for the whole server and offers no other way; it is read for each frame's header.
    allowLargeFrames: () => {
      // The field is private to `ws` and in none of its types.
      const { _receiver } = socket as unknown as { _receiver: { _maxPayload: number } };
      _receiver._maxPayload = MAX_FRAME_BYTES;
    },
  };
}

const listenOn =
  (clock: Clock, port: number, origins: readonly string[]): OpenListener =>
  arrived => {
    const server = createServer((request, response) => {
      response.writeHead(403, { 'content-length': 0, connection: 'close' }).end();
    });
    server.headersTimeout = 5_000;
    server.requestTimeout = 5_000;
    const sockets = new WebSocketServer({
      noServer: true,
      maxPayload: MAX_UNPAIRED_FRAME_BYTES,
      perMessageDeflate: false,
    });
    let current: WebSocket | undefined;
    server.on('upgrade', (request, socket, head) => {
      socket.on('error', () => socket.destroy());
      const { host, origin } = request.headers;
      if (current || !mayUpgrade({ url: request.url, host, origin }, port, origins)) return refuse(socket);
      sockets.handleUpgrade(request, socket, head, page => {
        current = page;
        const freed = () => {
          if (current === page) current = undefined;
        };
        page.on('close', freed);
        arrived(channelOf(clock, page, freed));
      });
    });
    const close = () => {
      current?.close(1000);
      const page = current;
      if (page) clock.after(CLOSING_MS, () => page.terminate());
      server.close();
      server.closeAllConnections();
    };
    const { promise, resolve, reject } = Promise.withResolvers<Listener>();
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      server.on('error', error => console.error(error));
      resolve({ close });
    });
    return promise;
  };

/** On the first of the ports that is free, as each agent's bridge holds one; `EADDRINUSE` when none is. */
export const loopbackListener =
  (clock: Clock, ports: readonly number[], origins: readonly string[]): OpenListener =>
  async arrived => {
    let taken: NodeJS.ErrnoException | undefined;
    for (const port of ports) {
      try {
        return await listenOn(clock, port, origins)(arrived);
      } catch (error) {
        taken = error as NodeJS.ErrnoException;
        if (taken.code !== 'EADDRINUSE') break;
      }
    }
    throw taken;
  };

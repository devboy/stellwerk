/** One connected page as the pairing sees it, and the port it comes in through. */

export type ChannelEvents = { frame(frame: string): void; closed(): void };

export type Channel = {
  send(frame: string): void;
  close(): void;
  /** Replaces whoever listened before. */
  listen(to: ChannelEvents): void;
  /** Lets frames grow from the size of a handshake to that of a whole desk. */
  allowLargeFrames(): void;
};

export type Listener = { close(): void };

/** Opens a port and hands each page that may come in to `arrived`, one at a time. */
export type OpenListener = (arrived: (channel: Channel) => void) => Promise<Listener>;

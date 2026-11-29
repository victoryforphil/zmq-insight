export type SocketType = "SUB" | "REQ";

export interface Connection {
  id: string;
  name: string;
  type: SocketType;
  endpoint: string;
  prefix: string;
}

export interface Frame {
  text: string | null;
  base64: string;
  bytes: number;
}

export interface Message {
  id: string;
  at: number;
  frames: Frame[];
}

export interface Exchange {
  reply: Message;
  elapsedMs: number;
}

export type SocketStatus = "connecting" | "connected" | "reconnecting";

export function isEndpoint(value: string): boolean {
  if (!/^tcp:\/\/(?:[\w.-]+|\[[0-9a-f:.]+\]):\d{1,5}$/i.test(value)) return false;
  const port = Number(value.slice(value.lastIndexOf(":") + 1));
  return port >= 1 && port <= 65535;
}

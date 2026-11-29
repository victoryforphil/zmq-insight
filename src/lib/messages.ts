import type { Message } from "../../shared/workbench";

const clock = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3, hour12: false,
});

export function formatTime(at: number) {
  return clock.format(at);
}

export function formatBytes(bytes: number) {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KiB`;
}

export function messageBytes(message: Message) {
  return message.frames.reduce((total, frame) => total + frame.bytes, 0);
}

export function topicName(message: Message) {
  const topic = message.frames[0]?.text;
  if (topic === null) return "(binary)";
  return topic || "(empty)";
}

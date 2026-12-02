import { useMemo, useState } from "react";
import type { Frame, Message } from "../../shared/workbench";
import { formatBytes, formatTime, messageBytes } from "@/lib/messages";
import { Button } from "./instrument/button";
import { EmptyState } from "./instrument/empty-state";
import { Inspector } from "./instrument/inspector";
import { Panel } from "./instrument/panel";
import { PayloadInspector, type PayloadMode } from "./instrument/payload-inspector";

function frameFormats(text: string | null): { mode: PayloadMode; disabled: readonly PayloadMode[] } {
  if (text === null) return { mode: "hex", disabled: ["text", "json"] };
  try {
    JSON.parse(text);
    return { mode: "json", disabled: [] };
  } catch {
    return { mode: "text", disabled: ["json"] };
  }
}

function FrameViewer({ frame }: { frame: Frame }) {
  const bytes = useMemo(() => Uint8Array.from(atob(frame.base64), byte => byte.charCodeAt(0)), [frame.base64]);
  const { mode, disabled } = frameFormats(frame.text);
  return <PayloadInspector label="Frame content" bytes={bytes} defaultMode={mode} disabledModes={disabled} />;
}

interface InspectorProps {
  message: Message | null;
  label: "Message inspector" | "Reply inspector";
  onInspect?: () => void;
}

export function MessageInspector({ message, label, onInspect }: InspectorProps) {
  return (
    <Panel className="dock-panel" bodyClassName="inspector-body" title={label} variant="strip"
      onFocusCapture={onInspect} onPointerEnter={onInspect}>
      {message ? (
        <InspectorBody key={message.id} message={message} initialFrame={label === "Message inspector" && message.frames.length > 1 ? 1 : 0} />
      ) : (
        <EmptyState className="fill-state" title={label === "Message inspector" ? "No message selected" : "No reply yet"} />
      )}
    </Panel>
  );
}

function InspectorBody({ message, initialFrame }: { message: Message; initialFrame: number }) {
  const [frameIndex, setFrameIndex] = useState(initialFrame);
  const frame = message.frames[frameIndex];
  return (
    <>
      <Inspector label="Message metadata" fields={[
        { key: "id", label: "ID", value: `#${message.id}`, kind: "mono" },
        { key: "received", label: "Received", value: formatTime(message.at), kind: "mono" },
        { key: "size", label: "Size", value: formatBytes(messageBytes(message)), kind: "mono" },
      ]} />
      <div className="frame-list" role="group" aria-label="Message frames">
        {message.frames.map((part, index) => (
          <Button key={index} size="sm" pressed={index === frameIndex} onClick={() => setFrameIndex(index)}>
            Frame {index + 1} <span className="frame-size iu-data">{formatBytes(part.bytes)}</span>
          </Button>
        ))}
      </div>
      {frame && <FrameViewer key={frameIndex} frame={frame} />}
    </>
  );
}

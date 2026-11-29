import { Braces, Check, Copy, ScanLine } from "lucide-react";
import { useState } from "react";
import type { Frame, Message } from "../../shared/workbench";
import { formatBytes, formatTime, messageBytes } from "@/lib/messages";
import { Button } from "./ui/button";

type Format = "JSON" | "Text" | "Hex";
const formats: Format[] = ["JSON", "Text", "Hex"];

function prettyJson(frame: Frame) {
  if (frame.text === null) return null;
  try {
    return JSON.stringify(JSON.parse(frame.text), null, 2);
  } catch {
    return null;
  }
}

function displayFrame(frame: Frame, format: Format) {
  if (format === "Hex") {
    const binary = atob(frame.base64);
    const lines: string[] = [];
    for (let offset = 0; offset < binary.length; offset += 16) {
      const values = Array.from(binary.slice(offset, offset + 16), (byte) => byte.charCodeAt(0).toString(16).padStart(2, "0"));
      lines.push(`${offset.toString(16).padStart(4, "0")}  ${values.join(" ")}`);
    }
    return lines.join("\n");
  }
  if (format === "JSON") return prettyJson(frame) ?? "";
  return frame.text ?? "";
}

function highlight(value: string) {
  // Tokenize already formatted JSON, leaving whitespace and punctuation intact.
  return value.split(/("(?:\\.|[^"\\])*"\s*:|"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?|true|false|null)/gi)
    .map((part, index) => index % 2 === 0 ? part : (
      <span key={index} className={part.endsWith(":") ? "code-key" : part.startsWith('"') ? "code-string" : "code-value"}>
        {part}
      </span>
    ));
}

function FrameViewer({ frame }: { frame: Frame }) {
  const json = prettyJson(frame);
  const [format, setFormat] = useState<Format>(json !== null ? "JSON" : frame.text === null ? "Hex" : "Text");
  const [copyState, setCopyState] = useState("");
  const value = displayFrame(frame, format);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopyState("Copied");
    } catch {
      setCopyState("Copy failed");
    }
  }

  return (
    <div className="payload">
      <div className="payload-toolbar">
        <div className="format-control" role="group" aria-label="Frame display format">
          {formats.map((option) => (
            <button
              type="button" key={option} aria-pressed={format === option}
              disabled={(option === "JSON" && json === null) || (option === "Text" && frame.text === null)}
              onClick={() => { setFormat(option); setCopyState(""); }}
            >
              {option}
            </button>
          ))}
        </div>
        <Button size="sm" variant="ghost" aria-label="Copy frame" onClick={copy}>
          {copyState === "Copied" ? <Check /> : <Copy />}
          <span aria-live="polite">{copyState || "Copy"}</span>
        </Button>
      </div>
      <pre tabIndex={0} aria-label={`${format} frame content`}>
        {value ? (format === "JSON" ? highlight(value) : value) : <span className="text-muted-foreground">(empty frame)</span>}
      </pre>
    </div>
  );
}

export function MessageInspector({ message, label }: { message: Message | null; label: "Message inspector" | "Reply inspector" }) {
  const [frameIndex, setFrameIndex] = useState(label === "Message inspector" && (message?.frames.length ?? 0) > 1 ? 1 : 0);
  const frame = message?.frames[frameIndex];
  return (
    <section className="panel inspector">
      <div className="panel-header">
        <h2><ScanLine />{label}</h2>
        {message && <span className="micro muted">#{message.id}</span>}
      </div>
      {!message ? (
        <div className="empty-state">
          <Braces />
          <strong>{label === "Message inspector" ? "No message selected" : "No reply yet"}</strong>
          <p>{label === "Message inspector" ? "Select a captured message to inspect its frames." : "Send a request to inspect the reply here."}</p>
        </div>
      ) : (
        <div className="inspector-body">
          <dl className="message-meta">
            <div><dt>Received</dt><dd>{formatTime(message.at)}</dd></div>
            <div><dt>Size</dt><dd>{formatBytes(messageBytes(message))}</dd></div>
            <div><dt>Frames</dt><dd>{message.frames.length}</dd></div>
          </dl>
          <p className="micro muted">Multipart frames</p>
          <div className="frame-list" role="group" aria-label="Message frames">
            {message.frames.map((part, index) => (
              <button key={index} aria-pressed={index === frameIndex} onClick={() => setFrameIndex(index)}>
                <span>Frame {index + 1}</span>
                <span>{formatBytes(part.bytes)}</span>
              </button>
            ))}
          </div>
          {frame && <FrameViewer key={`${message.id}-${frameIndex}`} frame={frame} />}
        </div>
      )}
    </section>
  );
}

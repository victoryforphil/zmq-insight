import { CircleX, Code2, Plus, Send, Terminal, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Connection, Exchange } from "../../shared/workbench";
import { MessageInspector } from "./message-inspector";
import { Button } from "./ui/button";

const initialFrame = { id: 0, text: '{\n  "command": "ping"\n}' };

export function RequestConsole({ connection }: { connection: Connection }) {
  const [frames, setFrames] = useState([initialFrame]);
  const [result, setResult] = useState<Exchange | null>(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const nextId = useRef(1);
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setSending(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: connection.endpoint, frames: frames.map((frame) => frame.text) }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? `Bridge returned HTTP ${response.status}.`);
      }
      setResult(await response.json() as Exchange);
    } catch (cause) {
      if (!controller.signal.aborted) setError((cause as Error).message);
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setSending(false);
    }
  }

  return (
    <>
      <div className="endpoint-bar">
        <div className="endpoint-info">
          <div className="connection-glyph"><Terminal /></div>
          <div className="endpoint-label"><strong>{connection.name}</strong><code title={connection.endpoint}>{connection.endpoint}</code></div>
          <span className="socket-type req">REQ</span>
        </div>
        <span className={`capture-status ${result ? "connected" : ""}`} role="status">
          <span />{sending ? "Waiting for reply" : result ? `Reply in ${result.elapsedMs} ms` : "Request / reply"}
        </span>
      </div>
      <div className="split-pane request-pane">
        <section className="panel">
          <div className="panel-header"><h2><Code2 />Compose request</h2><span className="micro muted">UTF-8</span></div>
          <form className="request-form" onSubmit={send}>
            <p className="muted text-sm">Frames are sent in order as one multipart ZeroMQ message.</p>
            {frames.map((frame, index) => (
              <div key={frame.id} className="request-frame">
                <div className="request-frame-heading">
                  <label htmlFor={`request-frame-${frame.id}`}>Frame {index + 1}</label>
                  <Button
                    type="button" size="sm" variant="ghost" aria-label={`Remove frame ${index + 1}`} disabled={frames.length === 1}
                    onClick={() => setFrames((current) => current.filter((part) => part.id !== frame.id))}
                  ><X /></Button>
                </div>
                <textarea
                  className="field" id={`request-frame-${frame.id}`} rows={4} value={frame.text} spellCheck={false}
                  onChange={(event) => setFrames((current) => current.map((part) =>
                    part.id === frame.id ? { ...part, text: event.target.value } : part,
                  ))}
                />
              </div>
            ))}
            {error && <p className="inline-notice" role="alert"><CircleX />{error}</p>}
            <div className="request-actions">
              <Button type="button" variant="outline" disabled={frames.length >= 32} onClick={() => {
                const id = nextId.current++;
                setFrames((current) => [...current, { id, text: "" }]);
              }}>
                <Plus /> Add frame
              </Button>
              <Button type="submit" disabled={sending}><Send />{sending ? "Sending…" : "Send request"}</Button>
            </div>
          </form>
        </section>
        <MessageInspector key={result?.reply.id ?? "empty"} message={result?.reply ?? null} label="Reply inspector" />
      </div>
    </>
  );
}

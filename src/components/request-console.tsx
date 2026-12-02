import { ArrowUpRight, Plus, Send, X } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Connection, Exchange } from "../../shared/workbench";
import { MessageInspector } from "./message-inspector";
import { Button } from "./instrument/button";
import { EmptyState } from "./instrument/empty-state";
import { Notice } from "./instrument/notice";
import { Panel } from "./instrument/panel";
import { Toolbar } from "./instrument/toolbar";

const initialFrames = [{ id: 0, text: '{\n  "command": "ping"\n}' }];

function useRequest(connection: Connection | undefined) {
  const [frames, setFrames] = useState(initialFrames);
  const [result, setResult] = useState<Exchange | null>(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const nextId = useRef(1);
  const active = useRef<AbortController | null>(null);

  useEffect(() => {
    setFrames(initialFrames);
    setResult(null);
    setError("");
    setSending(false);
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [connection?.id, connection?.endpoint]);

  async function send() {
    if (!connection || active.current) return false;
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
      const reply: Exchange = await response.json();
      if (controller.signal.aborted) return false;
      setResult(reply);
      return true;
    } catch (cause) {
      if (!controller.signal.aborted) setError((cause as Error).message);
      return false;
    } finally {
      if (active.current === controller) {
        active.current = null;
        setSending(false);
      }
    }
  }

  function addFrame() {
    const id = nextId.current++;
    setFrames((current) => current.length < 32 ? [...current, { id, text: "" }] : current);
  }

  function updateFrame(id: number, text: string) {
    setFrames((current) => current.map((part) => part.id === id ? { ...part, text } : part));
  }

  function removeFrame(id: number) {
    setFrames((current) => current.length > 1 ? current.filter((part) => part.id !== id) : current);
  }

  return { connection, result, frames, error, sending, send, addFrame, updateFrame, removeFrame };
}

const RequestContext = createContext<ReturnType<typeof useRequest> | null>(null);

export function RequestProvider({ connection, children }: { connection?: Connection; children: ReactNode }) {
  const request = useRequest(connection);
  return <RequestContext.Provider value={request}>{children}</RequestContext.Provider>;
}

export function RequestPanel({ showReply }: { showReply: (keepFocus?: boolean) => void }) {
  const request = useContext(RequestContext)!;
  const { connection, frames, result, sending, error } = request;
  if (!connection) return <EmptyState className="fill-state" title="Add a REQ endpoint to send requests" />;

  return (
    <form className="request-form" aria-label="Request editor" onSubmit={(event) => {
      event.preventDefault();
      void request.send().then((sent) => { if (sent) showReply(true); });
    }} onKeyDown={(event) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        event.currentTarget.requestSubmit();
      }
    }}>
      <Panel className="dock-panel" bodyClassName="request-body" variant="strip" toolsLabel="Request endpoint"
        tools={<div className="endpoint-info">
          <span className="socket-type">REQ</span>
          <strong title={connection.name}>{connection.name}</strong>
          <code title={connection.endpoint}>{connection.endpoint}</code>
        </div>}
        actions={result && <Button size="sm" icon={<ArrowUpRight />} title="Open reply" onClick={() => showReply()}>{result.elapsedMs} ms</Button>}>
        <div className="request-frames">
          {frames.map((frame, index) => (
            <div key={frame.id} className="request-frame">
              <div className="request-frame-heading">
                <label className="iu-field-label" htmlFor={`request-frame-${frame.id}`}>Frame {index + 1}</label>
                <Button size="sm" variant="ghost" iconOnly icon={<X />} aria-label={`Remove frame ${index + 1}`}
                  disabled={frames.length === 1} onClick={() => request.removeFrame(frame.id)} />
              </div>
              <textarea className="request-input iu-data" id={`request-frame-${frame.id}`} rows={3} value={frame.text}
                spellCheck={false} onChange={(event) => request.updateFrame(frame.id, event.target.value)} />
            </div>
          ))}
        </div>
        {error && <Notice variant="inline" tone="warning" title={error} />}
        <Toolbar label="Request actions" appearance="strip" className="request-actions"
          end={<Button size="sm" type="submit" variant="primary" icon={<Send />} disabled={sending}>{sending ? "Sending…" : "Send request"}</Button>}>
          <Button size="sm" icon={<Plus />} disabled={frames.length >= 32} onClick={request.addFrame}>Add frame</Button>
          <span className="request-hint" title="Send with Control or Command + Enter">UTF-8 · Ctrl/⌘ ↵</span>
        </Toolbar>
      </Panel>
    </form>
  );
}

export function ReplyPanel() {
  const request = useContext(RequestContext)!;
  return <MessageInspector message={request.result?.reply ?? null} label="Reply inspector" />;
}

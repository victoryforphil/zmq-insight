import { ArrowUpToLine, Pause, Play, Search, Trash2 } from "lucide-react";
import { createContext, useContext, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { Connection, Message } from "../../shared/workbench";
import { captureLimit, useSubscription } from "@/hooks/use-subscription";
import { formatBytes, formatTime, messageBytes, topicName } from "@/lib/messages";
import { MessageInspector } from "./message-inspector";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

const statusText = { connecting: "Connecting", connected: "Live", reconnecting: "Reconnecting", paused: "Paused" };

function payloadPreview(message: Message) {
  const frame = message.frames[1];
  if (!frame) return "—";
  if (frame.text === null) return "(binary)";
  return frame.text.slice(0, 160).replace(/\s+/g, " ").trim() || "(empty)";
}

function useCapture(connection: Connection | undefined) {
  const key = JSON.stringify([connection?.id, connection?.endpoint, connection?.prefix]);
  const [controls, setControls] = useState({ key, running: true, query: "", selectedId: "" });
  if (controls.key !== key) setControls({ key, running: true, query: "", selectedId: "" });

  const { messages, count, rate, status, notice, clear } = useSubscription(connection, controls.running);
  const needle = controls.query.trim().toLowerCase();
  const matching = needle ? messages.filter((message) =>
    message.frames.some((frame) => frame.text?.toLowerCase().includes(needle)),
  ) : messages;
  const pinned = matching.find((message) => message.id === controls.selectedId);
  const selected = pinned ?? matching[0] ?? null;

  return {
    connection, count, rate, status, notice, matching, pinned, selected,
    retained: messages.length,
    topics: new Set(messages.map((message) => message.frames[0]?.base64)).size,
    running: controls.running,
    query: controls.query,
    search: (query: string) => setControls((current) => ({ ...current, query })),
    select: (selectedId: string) => setControls((current) => ({ ...current, selectedId })),
    toggle: () => setControls((current) => ({ ...current, running: !current.running })),
    clear: () => {
      clear();
      setControls((current) => ({ ...current, selectedId: "" }));
    },
  };
}

const CaptureContext = createContext<ReturnType<typeof useCapture> | null>(null);

export function CaptureProvider({ connection, children }: { connection?: Connection; children: ReactNode }) {
  const capture = useCapture(connection);
  return <CaptureContext.Provider value={capture}>{children}</CaptureContext.Provider>;
}

export function TrafficPanel({ showMessage }: { showMessage: () => void }) {
  const capture = useContext(CaptureContext)!;
  const scroller = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const { connection, selected, matching, running, status } = capture;

  function keyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "/" && (event.target as HTMLElement).tagName !== "INPUT") {
      event.preventDefault();
      search.current?.focus();
    }
    if (!["ArrowUp", "ArrowDown"].includes(event.key) || !(event.target instanceof HTMLButtonElement)) return;
    const row = event.target.closest("li");
    const next = event.key === "ArrowUp" ? row?.previousElementSibling : row?.nextElementSibling;
    if (next instanceof HTMLElement && next.dataset.message) {
      event.preventDefault();
      capture.select(next.dataset.message);
      next.querySelector("button")?.focus();
    }
  }

  if (!connection) return <div className="empty-state">Add a SUB endpoint to start capturing.</div>;

  return (
    <section className="dock-panel traffic" aria-label="Traffic" onKeyDown={keyDown}>
      <div className="tool-strip endpoint-bar">
        <div className="endpoint-info">
          <span className="socket-type sub">SUB</span>
          <strong title={connection.name}>{connection.name}</strong>
          <code title={connection.endpoint}>{connection.endpoint}</code>
        </div>
        <span className={`capture-status ${status}`} role="status"><span />{statusText[status]}</span>
        <Button variant="outline" size="sm" onClick={capture.toggle}>
          {running ? <Pause /> : <Play />}{running ? "Pause" : "Resume"}
        </Button>
      </div>
      <div className="tool-strip traffic-tools">
        <label className="search-field">
          <Search />
          <Input ref={search} type="search" aria-label="Filter messages" placeholder="Filter topic or payload" title="Filter topic or payload (/)" value={capture.query} onChange={(event) => capture.search(event.target.value)} />
        </label>
        <span className="prefix-label" title={`Subscription: ${connection.prefix || "all topics"}`}>{connection.prefix || "All topics"}</span>
        <Button size="sm" variant="ghost" aria-label="Follow latest message" title="Follow latest message" disabled={!capture.pinned} onClick={() => {
          capture.select("");
          scroller.current?.scrollTo({ top: 0 });
        }}><ArrowUpToLine /></Button>
        <Button size="sm" variant="ghost" aria-label="Clear capture" title="Clear capture" disabled={capture.count === 0} onClick={capture.clear}><Trash2 /></Button>
      </div>
      {capture.notice && <p className="inline-notice" role="status">{capture.notice}</p>}
      <div className="traffic-scroll" ref={scroller}>
        <div className="traffic-columns traffic-row" aria-hidden="true"><span>Received</span><span>Topic / first frame</span><span className="traffic-preview">Payload preview</span><span>Frames</span><span>Size</span></div>
        {matching.length > 0 ? (
          <ul className="traffic-list" aria-label="Captured messages">
            {matching.map((message) => {
              const topic = topicName(message);
              return (
                <li key={message.id} data-message={message.id}>
                  <button className="traffic-row" aria-pressed={selected?.id === message.id} onClick={() => {
                    capture.select(message.id);
                    showMessage();
                  }}>
                    <time>{formatTime(message.at)}</time>
                    <span className="traffic-topic" title={topic}>{topic}</span>
                    <span className="traffic-preview">{payloadPreview(message)}</span>
                    <span>{message.frames.length}</span>
                    <span>{formatBytes(messageBytes(message))}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : <div className="empty-state">{capture.query.trim() ? "No matching messages" : status === "paused" ? "Capture paused" : "Waiting for messages"}</div>}
      </div>
      <div className="pane-status">
        <span title={`${capture.retained} of up to ${captureLimit} retained`}>{matching.length} shown / {capture.count.toLocaleString()} received</span>
        <span>{capture.topics} topics</span>
        <span title="Average over the last 10 seconds">{capture.rate.toFixed(1)} msg/s</span>
      </div>
    </section>
  );
}

export function MessagePanel() {
  const capture = useContext(CaptureContext)!;
  return <MessageInspector message={capture.selected} label="Message inspector" onInspect={() => {
    if (capture.selected && !capture.pinned) capture.select(capture.selected.id);
  }} />;
}

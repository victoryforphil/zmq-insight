import { ArrowUpToLine, Pause, Play, Trash2 } from "lucide-react";
import { createContext, useContext, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { Connection, Message } from "../../shared/workbench";
import { captureLimit, useSubscription } from "@/hooks/use-subscription";
import { formatBytes, formatTime, messageBytes, topicName } from "@/lib/messages";
import { MessageInspector } from "./message-inspector";
import { Button } from "./instrument/button";
import { FilterInput } from "./instrument/controls";
import { EmptyState } from "./instrument/empty-state";
import { Notice } from "./instrument/notice";
import { Panel } from "./instrument/panel";
import { SignalPlot } from "./instrument/signal-plot";
import { Status } from "./instrument/status";
import { StatusBar, StatusBarSegment } from "./instrument/status-bar";
import { DataTable, type Column } from "./instrument/table";
import { Toolbar } from "./instrument/toolbar";

const statusText = { connecting: "Connecting", connected: "Live", reconnecting: "Reconnecting", paused: "Paused" };

function payloadPreview(message: Message) {
  const frame = message.frames[1];
  if (!frame) return "—";
  if (frame.text === null) return "(binary)";
  return frame.text.slice(0, 160).replace(/\s+/g, " ").trim() || "(empty)";
}

const trafficColumns: readonly Column<Message>[] = [
  { key: "time", label: "Received", mono: true, width: "var(--received-width)", cell: message => {
    const time = formatTime(message.at);
    return <time title={time}>{time}</time>;
  } },
  { key: "topic", label: "Topic / first frame", cell: message => <span title={topicName(message)}>{topicName(message)}</span> },
  { key: "preview", label: "Payload preview", width: "40%", cell: message => payloadPreview(message) },
  { key: "frames", label: "Frames", numeric: true, width: "var(--frame-count-width)", cell: message => message.frames.length },
  { key: "size", label: "Size", numeric: true, width: "var(--message-size-width)", cell: message => formatBytes(messageBytes(message)) },
];

function useCapture(connection: Connection | undefined) {
  const key = JSON.stringify([connection?.id, connection?.endpoint, connection?.prefix]);
  const [controls, setControls] = useState({ key, running: true, query: "", selectedId: "" });
  if (controls.key !== key) setControls({ key, running: true, query: "", selectedId: "" });

  const { messages, count, rate, rateHistory, status, notice, clear } = useSubscription(connection, controls.running);
  const needle = controls.query.trim().toLowerCase();
  const matching = needle ? messages.filter((message) =>
    message.frames.some((frame) => frame.text?.toLowerCase().includes(needle)),
  ) : messages;
  const pinned = matching.find((message) => message.id === controls.selectedId);
  const selected = pinned ?? matching[0] ?? null;

  return {
    connection, count, rate, rateHistory, status, notice, matching, pinned, selected,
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
  const { connection, selected, matching, running, status, rateHistory } = capture;

  function keyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "/" && (event.target as HTMLElement).tagName !== "INPUT") {
      event.preventDefault();
      search.current?.focus();
    }
    if ((event.key !== "ArrowUp" && event.key !== "ArrowDown") || !(event.target instanceof HTMLTableRowElement)) return;
    // DataTable moves the focus before this event bubbles. Also pin the newly focused message.
    const row = document.activeElement;
    if (row instanceof HTMLTableRowElement && row !== event.target) {
      const message = matching[row.sectionRowIndex];
      if (message) capture.select(message.id);
    }
  }

  if (!connection) return <EmptyState className="fill-state" title="Add a SUB endpoint to start capturing" />;

  return (
    <Panel className="dock-panel traffic" bodyClassName="traffic-body" title="Traffic" variant="strip" onKeyDown={keyDown}
      tools={<div className="endpoint-info">
        <span className="socket-type">SUB</span>
        <strong title={connection.name}>{connection.name}</strong>
        <code title={connection.endpoint}>{connection.endpoint}</code>
      </div>}
      actions={<>
        <Status tone={status === "connected" ? "nominal" : status === "reconnecting" ? "caution" : "neutral"} role="status">{statusText[status]}</Status>
        <Button size="sm" icon={running ? <Pause /> : <Play />} onClick={capture.toggle}>{running ? "Pause" : "Resume"}</Button>
      </>}>
      <Toolbar label="Capture controls" appearance="strip" className="traffic-tools"
        end={<>
          <span className="prefix-label" title={`Subscription: ${connection.prefix || "all topics"}`}>{connection.prefix || "All topics"}</span>
          <Button size="sm" variant="ghost" iconOnly icon={<ArrowUpToLine />} aria-label="Follow latest message" title="Follow latest message" disabled={!capture.pinned} onClick={() => {
            capture.select("");
            scroller.current?.querySelector(".traffic-table")?.scrollTo({ top: 0 });
          }} />
          <Button size="sm" variant="ghost" iconOnly icon={<Trash2 />} aria-label="Clear capture" title="Clear capture" disabled={capture.count === 0} onClick={capture.clear} />
        </>}>
        <FilterInput ref={search} label="Filter messages" placeholder="Filter topic or payload"
          shortcut={{ label: "/", keys: "/" }} value={capture.query} onChange={capture.search} />
      </Toolbar>
      {capture.notice && <Notice variant="inline" tone="caution" title={capture.notice} />}
      <div className="traffic-scroll" ref={scroller}>
        <DataTable label="Captured messages" className="traffic-table" rows={matching} columns={trafficColumns}
          rowKey={message => message.id}
          selectedKey={selected?.id}
          onRowSelect={id => { capture.select(id); showMessage(); }}
          empty={<EmptyState title={capture.query.trim() ? "No matching messages" : status === "paused" ? "Capture paused" : "Waiting for messages"} />} />
      </div>
      {rateHistory.some(sample => sample !== null) && (
        <SignalPlot className="capture-rate" label="Capture rate history" unit="msg/s" duration={29} timeDirection="lookback"
          height={116} legend="none" domain={[0, Math.max(4, ...rateHistory.map(sample => sample ?? 0))]}
          traces={[{ id: "rate", label: "Capture rate", samples: rateHistory }]} />
      )}
      <StatusBar label="Capture totals">
        <StatusBarSegment numeric title={`${capture.retained} of up to ${captureLimit} retained`}>{matching.length} shown / {capture.count.toLocaleString()} received</StatusBarSegment>
        <StatusBarSegment numeric>{capture.topics} topics</StatusBarSegment>
        <StatusBarSegment numeric title="Average over the last 10 seconds">{capture.rate.toFixed(1)} msg/s</StatusBarSegment>
      </StatusBar>
    </Panel>
  );
}

export function MessagePanel() {
  const capture = useContext(CaptureContext)!;
  return <MessageInspector message={capture.selected} label="Message inspector" onInspect={() => {
    if (capture.selected && !capture.pinned) capture.select(capture.selected.id);
  }} />;
}

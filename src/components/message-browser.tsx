import { Activity, ArrowDownLeft, ArrowUpToLine, ChevronRight, CirclePause, Inbox, Layers3, Pause, Play, Radio, Search, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import type { Connection, Message } from "../../shared/workbench";
import { captureLimit, useSubscription } from "@/hooks/use-subscription";
import { formatBytes, formatTime, messageBytes, topicName } from "@/lib/messages";
import { MessageInspector } from "./message-inspector";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

function MessageRow({ message, selected, onSelect }: { message: Message; selected: boolean; onSelect: () => void }) {
  const topic = topicName(message);
  return (
    <li>
      <button className="traffic-row" aria-pressed={selected} onClick={onSelect}>
        <span className="traffic-time">{formatTime(message.at)}</span>
        <span className="traffic-topic" title={topic}><span className="topic-dot" />{topic}</span>
        <span className="traffic-size">{formatBytes(messageBytes(message))}</span>
        <ChevronRight className="traffic-arrow" />
      </button>
    </li>
  );
}

const statusText = { connecting: "Connecting", connected: "Live capture", reconnecting: "Reconnecting", paused: "Paused" };

export function MessageBrowser({ connection }: { connection: Connection }) {
  const [running, setRunning] = useState(true);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string>();
  const list = useRef<HTMLUListElement>(null);
  const inspector = useRef<HTMLElement>(null);
  const { messages, count, rate, status, notice, clear } = useSubscription(connection.endpoint, connection.prefix, running);
  const needle = query.trim().toLowerCase();
  const matching = needle ? messages.filter((message) =>
    message.frames.some((frame) => frame.text?.toLowerCase().includes(needle)),
  ) : messages;
  const pinned = matching.find((message) => message.id === selectedId);
  const selected = pinned ?? matching[0] ?? null;
  const topics = new Set(messages.map(topicName));

  return (
    <>
      <div className="endpoint-bar">
        <div className="endpoint-info">
          <div className="connection-glyph"><Radio /></div>
          <div className="endpoint-label">
            <strong>{connection.name}</strong>
            <code title={connection.endpoint}>{connection.endpoint}</code>
          </div>
          <span className="socket-type sub">SUB</span>
        </div>
        <div className="endpoint-actions">
          <span className={`capture-status ${status}`} role="status"><span />{statusText[status]}</span>
          <Button variant="outline" onClick={() => setRunning(!running)}>
            {running ? <Pause /> : <Play />}{running ? "Pause" : "Resume"}
          </Button>
        </div>
      </div>
      <div className="metrics">
        <div className="metric">
          <div><ArrowDownLeft />Messages received</div><strong>{count.toLocaleString()}</strong>
          <span>This capture</span>
        </div>
        <div className="metric">
          <div><Activity />Message rate</div><strong>{rate.toFixed(1)} <small>msg/s</small></strong>
          <span>Last 10 seconds</span>
        </div>
        <div className="metric">
          <div><Layers3 />Active topics</div><strong>{topics.size}</strong>
          <span>In retained messages</span>
        </div>
      </div>
      {notice && <p className="inline-notice" role="status">{notice}</p>}
      <div className="split-pane">
        <section className="panel traffic">
          <div className="panel-header">
            <h2><Inbox />Incoming messages</h2>
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" aria-label="Follow latest message" title={pinned ? "Follow latest message" : "Following latest"} disabled={!pinned} onClick={() => {
                setSelectedId(undefined);
                list.current?.scrollTo({ top: 0 });
              }}>
                <ArrowUpToLine /><span className="hidden sm:inline">Latest</span>
              </Button>
              <Button size="sm" variant="ghost" aria-label="Clear capture" disabled={count === 0} onClick={() => { clear(); setSelectedId(undefined); }}>
                <Trash2 /><span className="hidden sm:inline">Clear</span>
              </Button>
            </div>
          </div>
          <div className="traffic-tools">
            <label className="search-field">
              <Search />
              <Input type="search" aria-label="Filter messages" placeholder="Filter by topic or payload…" value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <span className="micro prefix-label" title={connection.prefix || "All topics"}>{connection.prefix || "ALL TOPICS"}</span>
          </div>
          <div className="traffic-columns traffic-row" aria-hidden="true"><span>Received</span><span>Topic / first frame</span><span>Size</span><span /></div>
          {matching.length ? (
            <ul className="traffic-list" aria-label="Captured messages" ref={list}>
              {matching.map((message) => <MessageRow key={message.id} message={message} selected={selected?.id === message.id} onSelect={() => {
                setSelectedId(message.id);
                if (matchMedia("(max-width: 860px)").matches) inspector.current?.scrollIntoView({ block: "start" });
              }} />)}
            </ul>
          ) : (
            <div className="empty-state">
              {status === "paused" ? <CirclePause /> : <Radio />}
              <strong>{needle ? "No matching messages" : status === "paused" ? "Capture paused" : "Waiting for messages"}</strong>
              <p>{needle ? "Try another topic or text fragment." : "Messages appear here as the publisher sends them."}</p>
            </div>
          )}
          <div className="traffic-footer"><span>{matching.length} shown · {messages.length} / {captureLimit} retained</span><span>Newest first</span></div>
        </section>
        <MessageInspector message={selected} label="Message inspector" sectionRef={inspector} onInspect={() => {
          if (selected && !pinned) setSelectedId(selected.id);
        }} />
      </div>
    </>
  );
}

import { ArrowUpRight, ChevronRight, CircleDot, PanelLeft, Plug, Plus, Radio, Terminal, X } from "lucide-react";
import { useState } from "react";
import type { Connection, SocketType } from "../shared/workbench";
import brand from "./brand.svg";
import { ConnectionDialog } from "@/components/connection-dialog";
import { ConnectionList } from "@/components/connection-list";
import { MessageBrowser } from "@/components/message-browser";
import { RequestConsole } from "@/components/request-console";
import { Button } from "@/components/ui/button";
import { useConnections } from "@/hooks/use-connections";

const views = {
  SUB: { label: "Message browser", icon: Radio, description: "Subscribe to live ZeroMQ traffic and inspect multipart messages." },
  REQ: { label: "Request console", icon: Terminal, description: "Compose multipart requests and inspect replies from a ZeroMQ peer." },
  connections: { label: "Connections", icon: Plug, description: "Manage the endpoints you use in this workspace." },
} as const;

type View = keyof typeof views;

export function App() {
  const { connections, setConnections, bridgeOnline, storageError } = useConnections();
  const [view, setView] = useState<View>("SUB");
  const [selected, setSelected] = useState<Partial<Record<SocketType, string>>>({});
  const [editing, setEditing] = useState<{ connection?: Connection } | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const active = view === "connections" ? undefined : connections.find((item) => item.type === view && item.id === selected[view])
    ?? connections.find((item) => item.type === view);

  function navigate(next: View) {
    setView(next);
    setSidebarOpen(false);
  }

  function open(connection: Connection) {
    setSelected((current) => ({ ...current, [connection.type]: connection.id }));
    navigate(connection.type);
  }

  function save(connection: Connection) {
    const previous = editing?.connection;
    setConnections((current) => previous
      ? (current ?? []).map((item) => item.id === connection.id ? connection : item)
      : [...(current ?? []), connection],
    );
    setEditing(null);
    if (!previous || view !== "connections") open(connection);
  }

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="top-left">
          <Button className="mobile-toggle" size="icon" variant="ghost" aria-label={sidebarOpen ? "Close navigation" : "Open navigation"} aria-expanded={sidebarOpen} aria-controls="sidebar" onClick={() => setSidebarOpen(!sidebarOpen)}>
            {sidebarOpen ? <X /> : <PanelLeft />}
          </Button>
          <div className="brand"><img src={brand} alt="" /><span>ZMQ <strong>Insight</strong></span></div>
          <div className="breadcrumb"><span>Workspace</span><ChevronRight /><strong>{views[view].label}</strong></div>
        </div>
        <Button className="new-connection" onClick={() => setEditing({})}><Plus /><span>New connection</span></Button>
      </header>

      {sidebarOpen && <button className="sidebar-scrim" aria-label="Dismiss navigation" onClick={() => setSidebarOpen(false)} />}
      <aside id="sidebar" className={`sidebar${sidebarOpen ? " sidebar-open" : ""}`}>
        <div className="workspace-heading">
          <div className="workspace-icon"><CircleDot /></div>
          <div><strong>Local workspace</strong><span>ZeroMQ workbench</span></div>
        </div>
        <nav aria-label="Workspace">
          <h2 className="micro sidebar-heading">Explore</h2>
          {(Object.keys(views) as View[]).map((key) => {
            const Icon = views[key].icon;
            return <button key={key} aria-current={view === key ? "page" : undefined} className="nav-item" onClick={() => navigate(key)}><Icon />{views[key].label}</button>;
          })}
        </nav>
        <div className="saved-section">
          <div className="saved-heading">
            <h2 className="micro sidebar-heading">Connections</h2>
            <Button size="sm" variant="ghost" aria-label="Add connection" onClick={() => setEditing({})}><Plus /></Button>
          </div>
          <ul className="saved-list">
            {connections.map((connection) => (
              <li key={connection.id}>
                <button className="saved-item" aria-current={active?.id === connection.id ? "true" : undefined} onClick={() => open(connection)}>
                  <span className={`saved-dot ${connection.type.toLowerCase()}`} />
                  <span className="saved-name" title={connection.name}>{connection.name}</span>
                  <span className={`socket-type ${connection.type.toLowerCase()}`}>{connection.type}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <a className="sidebar-help" href="https://zeromq.org/get-started/" target="_blank" rel="noreferrer">
          ZeroMQ guide <ArrowUpRight />
        </a>
      </aside>

      <main className="workspace">
        <div className="page-heading">
          <div className="micro page-kicker"><span />WORKBENCH</div>
          <h1>{views[view].label}</h1>
          <p>{views[view].description}</p>
        </div>
        {storageError && <p className="inline-notice" role="alert">Connections could not be saved. Changes may be lost when you close the workspace.</p>}
        {view === "connections" ? (
          <ConnectionList connections={connections} onOpen={open} onAdd={() => setEditing({})}
            onEdit={(connection) => setEditing({ connection })}
            onRemove={(id) => setConnections((current) => (current ?? []).filter((item) => item.id !== id))}
          />
        ) : active ? (
          active.type === "SUB" ? (
            <MessageBrowser key={`${active.id}-${active.endpoint}-${active.prefix}`} connection={active} />
          ) : (
            <RequestConsole key={`${active.id}-${active.endpoint}`} connection={active} />
          )
        ) : (
          <div className="panel empty-state">
            <Plug />
            <strong>{bridgeOnline === null ? "Connecting to the bridge" : `No ${view} connection`}</strong>
            <p>{bridgeOnline === false ? "Start the ZeroMQ bridge to load the lab connections." : "Add or select an endpoint to continue."}</p>
            <Button variant="outline" onClick={() => setEditing({})}><Plus /> New connection</Button>
          </div>
        )}
      </main>

      <footer className="status-bar">
        <span className={bridgeOnline ? "bridge-ready" : ""}><span className="status-dot" />{bridgeOnline === null ? "Checking bridge" : bridgeOnline ? "Bridge connected" : "Bridge unavailable"}</span>
        <span>ZeroMQ <span className="status-divider" /> TCP</span>
      </footer>

      {editing && <ConnectionDialog connection={editing.connection} initialType={view === "REQ" ? "REQ" : "SUB"} onSave={save} onClose={() => setEditing(null)} />}
    </div>
  );
}

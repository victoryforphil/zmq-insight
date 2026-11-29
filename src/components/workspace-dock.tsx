import { DockviewReact, type DockviewApi, type DockviewReadyEvent, type IDockviewPanelHeaderProps, type IDockviewPanelProps, type SerializedDockview } from "dockview";
import { Inbox, PanelTop, Plug, ScanLine, Terminal, X } from "lucide-react";
import { createContext, useContext, useEffect, useRef, type ComponentProps } from "react";
import "dockview/dist/styles/dockview.css";
import { ConnectionList } from "./connection-list";
import { MessagePanel, TrafficPanel } from "./message-browser";
import { ReplyPanel, RequestPanel } from "./request-console";
import { Button } from "./ui/button";
import "./workspace-dock.css";

export const panels = {
  traffic: { title: "Traffic", icon: Inbox },
  message: { title: "Message", icon: ScanLine },
  request: { title: "Request", icon: Terminal },
  reply: { title: "Reply", icon: ScanLine },
  connections: { title: "Connections", icon: Plug },
} as const;

export type PanelId = keyof typeof panels;
type DockMode = "wide" | "compact";

const ConnectionsContext = createContext<ComponentProps<typeof ConnectionList> | null>(null);

function DockTab({ api }: IDockviewPanelHeaderProps) {
  const { title, icon: Icon } = panels[api.id as PanelId];
  return (
    <div className="dock-tab">
      <Icon />
      <span>{title}</span>
      <button type="button" title={`Close ${title} pane`} aria-label={`Close ${title} pane`} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => {
        event.stopPropagation();
        api.close();
      }}><X /></button>
    </div>
  );
}

const components = {
  traffic: ({ containerApi }: IDockviewPanelProps) => <TrafficPanel showMessage={() => revealPanel(containerApi, "message", true)} />,
  message: MessagePanel,
  request: ({ containerApi }: IDockviewPanelProps) => <RequestPanel showReply={(keepFocus) => revealPanel(containerApi, "reply", keepFocus)} />,
  reply: ReplyPanel,
  connections: () => <ConnectionList {...useContext(ConnectionsContext)!} />,
};

function isCompact(api: DockviewApi) {
  return api.width < 690 || matchMedia("(max-width: 880px)").matches;
}

export function revealPanel(api: DockviewApi | null, id: PanelId, keepFocus = false) {
  if (!api) return;
  const existing = api.getPanel(id);
  if (existing) {
    if (!keepFocus || !existing.api.isVisible) existing.api.setActive();
    return;
  }
  const references = {
    traffic: ["message", "left"],
    message: ["traffic", "right"],
    request: ["traffic", "below"],
    reply: ["message", "below"],
    connections: ["traffic", "within"],
  } as const;
  const [reference, direction] = references[id];
  const referencePanel = api.getPanel(reference) ?? (id === "reply" ? api.getPanel("request") : api.activePanel);
  const compact = isCompact(api);
  const previous = api.activePanel;
  api.addPanel({
    id,
    component: id,
    title: panels[id].title,
    position: referencePanel ? {
      referencePanel,
      direction: compact ? "within" : id === "reply" && !api.getPanel("message") ? "right" : direction,
    } : undefined,
    initialWidth: compact ? undefined : Math.round(api.width * (id === "traffic" ? 0.6 : 0.4)),
    minimumWidth: compact ? 135 : 185,
    minimumHeight: 110,
  });
  if (keepFocus && !compact) previous?.api.setActive();
}

export function openTool(api: DockviewApi | null, id: "traffic" | "request") {
  if (!api) return;
  revealPanel(api, id);
  if (!isCompact(api)) {
    const sibling = id === "request" ? "reply" : "message";
    if (!api.getPanel(sibling)) revealPanel(api, sibling);
    revealPanel(api, id);
  }
}

export function resetDock(api: DockviewApi) {
  api.clear();
  revealPanel(api, "traffic");
  revealPanel(api, "message", true);
  revealPanel(api, "traffic");
}

function DockWatermark({ containerApi }: { containerApi: DockviewApi }) {
  return (
    <div className="empty-state dock-watermark">
      <PanelTop />
      <Button variant="outline" size="sm" onClick={() => resetDock(containerApi)}>Restore default layout</Button>
    </div>
  );
}

async function readLayout(mode: DockMode, desktop: boolean, signal: AbortSignal): Promise<SerializedDockview | null> {
  if (desktop) {
    const response = await fetch(`/api/layout/${mode}`, { signal, cache: "no-store" });
    return response.ok ? response.json() : null;
  }
  return JSON.parse(localStorage.getItem(`zmq-insight.dock.v1.${mode}`) ?? "null");
}

async function saveLayout(mode: DockMode, desktop: boolean, layout: SerializedDockview) {
  const body = JSON.stringify(layout);
  if (desktop) {
    await fetch(`/api/layout/${mode}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    });
  } else {
    localStorage.setItem(`zmq-insight.dock.v1.${mode}`, body);
  }
}

interface DockProps {
  connections: ComponentProps<typeof ConnectionList>;
  mode: DockMode;
  desktop: boolean;
  onReady: (api: DockviewApi | null) => void;
}

export function WorkspaceDock({ connections, mode, desktop, onReady }: DockProps) {
  const cleanup = useRef<() => void>(() => {});
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => () => cleanup.current(), []);

  function ready({ api }: DockviewReadyEvent) {
    const controller = new AbortController();
    let unsubscribe: (() => void) | undefined;
    let pending = Promise.resolve();

    async function initialize() {
      const saved = await readLayout(mode, desktop, controller.signal).catch(() => null);
      if (controller.signal.aborted) return;
      if (root.current) api.layout(root.current.clientWidth, root.current.clientHeight);
      try {
        if (!saved || Object.entries(saved.panels).some(([id, panel]) => !Object.hasOwn(panels, id) || panel.contentComponent !== id)) resetDock(api);
        else api.fromJSON(saved);
      } catch {
        resetDock(api);
      }
      const subscription = api.onDidLayoutChange(() => {
        const layout = api.toJSON();
        pending = pending.then(() => saveLayout(mode, desktop, layout)).catch(() => {});
      });
      unsubscribe = () => subscription.dispose();
      onReady(api);
    }

    cleanup.current();
    cleanup.current = () => {
      controller.abort();
      unsubscribe?.();
      onReady(null);
    };
    void initialize();
  }

  return (
    <ConnectionsContext.Provider value={connections}>
      <DockviewReact
        ref={root}
        className="dockview-theme-dark insight-dock"
        components={components}
        defaultTabComponent={DockTab}
        watermarkComponent={DockWatermark}
        onReady={ready}
        dndStrategy="pointer"
        disableFloatingGroups
        tabGroupAccent="off"
      />
    </ConnectionsContext.Provider>
  );
}

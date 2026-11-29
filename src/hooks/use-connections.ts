import { useEffect, useState } from "react";
import { isEndpoint, type Connection } from "../../shared/workbench";

const storageKey = "zmq-insight.connections";

function readConnections(): Connection[] | null {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (Array.isArray(stored) && stored.every((connection) =>
      connection && typeof connection.id === "string" && typeof connection.name === "string" &&
      (connection.type === "SUB" || connection.type === "REQ") &&
      typeof connection.endpoint === "string" && isEndpoint(connection.endpoint) &&
      typeof connection.prefix === "string",
    )) return stored;
  } catch {
    // Fall back to the lab connections when stored data is unavailable.
  }
  return null;
}

export function useConnections() {
  const [connections, setConnections] = useState(readConnections);
  const [bridgeOnline, setBridgeOnline] = useState<boolean | null>(null);
  const [storageError, setStorageError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const response = await fetch("/api/defaults", { signal: controller.signal });
        if (!response.ok) throw new Error("Bridge unavailable");
        const defaults: Connection[] = await response.json();
        setConnections((current) => current ?? defaults);
        setBridgeOnline(true);
      } catch {
        if (!controller.signal.aborted) setBridgeOnline(false);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 5000);
      }
    }
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (connections === null) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(connections));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [connections]);

  return { connections: connections ?? [], setConnections, bridgeOnline, storageError };
}

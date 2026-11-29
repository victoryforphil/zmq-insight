import { ArrowUpRight, Pencil, Plus, Radio, Terminal, Trash2 } from "lucide-react";
import { useState } from "react";
import type { Connection } from "../../shared/workbench";
import { Button } from "./ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

interface Props {
  connections: Connection[];
  onOpen: (connection: Connection) => void;
  onEdit: (connection: Connection) => void;
  onRemove: (id: string) => Promise<void>;
  onAdd: () => void;
}

export function ConnectionList({ connections, onOpen, onEdit, onRemove, onAdd }: Props) {
  const [removing, setRemoving] = useState<Connection | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    if (!removing) return;
    setSaving(true);
    try {
      await onRemove(removing.id);
      setRemoving(null);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <section className="panel">
        <div className="panel-header"><h2>Saved endpoints</h2><span className="micro muted">{connections.length} saved</span></div>
        {connections.length === 0 ? (
          <div className="empty-state">
            <Radio /><strong>No saved connections</strong>
            <p>Add an endpoint to start working with ZeroMQ.</p>
            <Button variant="outline" onClick={onAdd}><Plus /> New connection</Button>
          </div>
        ) : (
          <ul className="connection-list">
            {connections.map((connection) => {
              const Icon = connection.type === "SUB" ? Radio : Terminal;
              return (
                <li key={connection.id}>
                  <div className="connection-glyph"><Icon /></div>
                  <div className="connection-details">
                    <h3>{connection.name} <span className={`socket-type ${connection.type.toLowerCase()}`}>{connection.type}</span></h3>
                    <p>{connection.endpoint}{connection.type === "SUB" && connection.prefix && ` · ${connection.prefix}`}</p>
                  </div>
                  <div className="connection-actions">
                    <Button variant="ghost" size="sm" onClick={() => onEdit(connection)} aria-label={`Edit ${connection.name}`}><Pencil /></Button>
                    <Button variant="ghost" size="sm" onClick={() => { setRemoving(connection); setError(""); }} aria-label={`Remove ${connection.name}`}><Trash2 /></Button>
                    <Button variant="outline" size="sm" onClick={() => onOpen(connection)} aria-label={`Open ${connection.name}`}>
                      <span className="hidden sm:inline">Open</span><ArrowUpRight />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {removing && (
        <Dialog open onOpenChange={(open) => { if (!open && !saving) setRemoving(null); }}>
          <DialogContent>
            <DialogTitle className="pr-8 text-lg font-semibold">Remove connection?</DialogTitle>
            <DialogDescription className="mt-2 text-sm text-muted-foreground">
              “{removing.name}” will be removed from your saved endpoints.
            </DialogDescription>
            {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <DialogClose asChild><Button variant="outline" autoFocus disabled={saving}>Cancel</Button></DialogClose>
              <Button variant="destructive" onClick={remove} disabled={saving}>{saving ? "Removing…" : "Remove"}</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

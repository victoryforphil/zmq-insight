import { ArrowUpRight, Pencil, Plus, Radio, Terminal, Trash2 } from "lucide-react";
import { useState } from "react";
import type { Connection } from "../../shared/workbench";
import { Button } from "./ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

interface Props {
  connections: Connection[];
  onOpen: (connection: Connection) => void;
  onEdit: (connection: Connection) => void;
  onRemove: (id: string) => void;
  onAdd: () => void;
}

export function ConnectionList({ connections, onOpen, onEdit, onRemove, onAdd }: Props) {
  const [removing, setRemoving] = useState<Connection | null>(null);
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
                    <Button variant="ghost" size="sm" onClick={() => setRemoving(connection)} aria-label={`Remove ${connection.name}`}><Trash2 /></Button>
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
        <Dialog open onOpenChange={(open) => { if (!open) setRemoving(null); }}>
          <DialogContent>
            <DialogTitle className="pr-8 text-lg font-semibold">Remove connection?</DialogTitle>
            <DialogDescription className="mt-2 text-sm text-muted-foreground">
              “{removing.name}” will be removed from your saved endpoints.
            </DialogDescription>
            <div className="mt-5 flex justify-end gap-2">
              <DialogClose asChild><Button variant="outline" autoFocus>Cancel</Button></DialogClose>
              <Button variant="destructive" onClick={() => { onRemove(removing.id); setRemoving(null); }}>Remove</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

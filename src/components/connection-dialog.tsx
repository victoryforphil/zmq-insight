import { useState, type FormEvent } from "react";
import { isEndpoint, type Connection, type SocketType } from "../../shared/workbench";
import { Button } from "./ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";

interface Props {
  connection?: Connection;
  initialType: SocketType;
  onSave: (connection: Connection) => Promise<void>;
  onClose: () => void;
}

export function ConnectionDialog({ connection, initialType, onSave, onClose }: Props) {
  const [type, setType] = useState<SocketType>(connection?.type ?? initialType);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name")).trim();
    const endpoint = String(data.get("endpoint")).trim();
    const prefix = type === "SUB" ? String(data.get("prefix")) : "";
    if (!name) return setError("Enter a connection name.");
    if (!isEndpoint(endpoint)) return setError("Enter a TCP host and port, such as tcp://127.0.0.1:5556.");
    if (new TextEncoder().encode(prefix).byteLength > 256) return setError("The topic prefix can be at most 256 bytes.");
    setSaving(true);
    setError("");
    try {
      await onSave({ id: connection?.id ?? crypto.randomUUID(), name, endpoint, type, prefix });
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent>
        <DialogTitle className="pr-7 text-lg font-semibold">{connection ? "Edit connection" : "New connection"}</DialogTitle>
        <DialogDescription className="mt-1 text-sm text-muted-foreground">
          Add an endpoint the ZeroMQ bridge can reach.
        </DialogDescription>
        <form className="dialog-form" onSubmit={submit}>
          <label>Name<Input name="name" placeholder="Local telemetry" defaultValue={connection?.name} maxLength={64} required /></label>
          <label>Socket type
            <select className="field" value={type} onChange={(event) => setType(event.target.value as SocketType)}>
              <option value="SUB">SUB · Listen to a publisher</option>
              <option value="REQ">REQ · Send a request</option>
            </select>
          </label>
          <label>Endpoint
            <Input className="font-mono" name="endpoint" placeholder={type === "SUB" ? "tcp://127.0.0.1:5556" : "tcp://127.0.0.1:5555"} defaultValue={connection?.endpoint} required />
          </label>
          {type === "SUB" && (
            <label>Topic prefix
              <Input className="font-mono" name="prefix" placeholder="All topics" defaultValue={connection?.prefix} />
              <span className="muted font-normal">Leave empty to subscribe to every topic.</span>
            </label>
          )}
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <DialogClose asChild><Button type="button" variant="outline" disabled={saving}>Cancel</Button></DialogClose>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save connection"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

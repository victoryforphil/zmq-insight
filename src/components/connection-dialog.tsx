import { useState, type FormEvent } from "react";
import { isEndpoint, type Connection, type SocketType } from "../../shared/workbench";
import { Button } from "./instrument/button";
import { Select, TextInput } from "./instrument/fields";
import { Notice } from "./instrument/notice";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";


const sockets = [
  { value: "SUB", label: "SUB · Listen to a publisher" },
  { value: "REQ", label: "REQ · Send a request" },
];

interface Props {
  connection?: Connection;
  initialType: SocketType;
  onSave: (connection: Connection) => Promise<void>;
  onClose: () => void;
}

export function ConnectionDialog({ connection, initialType, onSave, onClose }: Props) {
  const [type, setType] = useState<SocketType>(connection?.type ?? initialType);
  const [name, setName] = useState(connection?.name ?? "");
  const [endpoint, setEndpoint] = useState(connection?.endpoint ?? "");
  const [prefix, setPrefix] = useState(connection?.prefix ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const topic = type === "SUB" ? prefix : "";
    if (!name.trim()) return setError("Enter a connection name.");
    if (!isEndpoint(endpoint.trim())) return setError("Enter a TCP host and port, such as tcp://127.0.0.1:5556.");
    if (new TextEncoder().encode(topic).byteLength > 256) return setError("The topic prefix can be at most 256 bytes.");
    setSaving(true);
    setError("");
    try {
      await onSave({ id: connection?.id ?? crypto.randomUUID(), name: name.trim(), endpoint: endpoint.trim(), type, prefix: topic });
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent>
        <DialogTitle className="dialog-title">{connection ? "Edit connection" : "New connection"}</DialogTitle>
        <DialogDescription className="dialog-description">
          Add an endpoint the ZeroMQ bridge can reach.
        </DialogDescription>
        <form className="dialog-form" onSubmit={submit}>
          <TextInput label="Name" name="name" placeholder="Local telemetry" value={name} onChange={setName} maxLength={64} required />
          <Select label="Socket type" options={sockets} value={type} onChange={value => {
            const next = value as SocketType;
            if (next === "SUB") setPrefix(connection?.prefix ?? "");
            setType(next);
          }} />
          <TextInput label="Endpoint" name="endpoint" className="mono-field"
            placeholder={type === "SUB" ? "tcp://127.0.0.1:5556" : "tcp://127.0.0.1:5555"} value={endpoint} onChange={setEndpoint} required />
          {type === "SUB" && <TextInput label="Topic prefix" name="prefix" className="mono-field"
            placeholder="All topics" value={prefix} onChange={setPrefix} help="Leave empty to subscribe to every topic." />}
          {error && <Notice variant="inline" tone="warning" title={error} />}
          <div className="dialog-actions">
            <DialogClose asChild><Button type="button" disabled={saving}>Cancel</Button></DialogClose>
            <Button variant="primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save connection"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CANCELLATION_REASONS, INCIDENT_REASONS, validReason } from "@/lib/cancellation";

export function ReasonDialog({ open, onClose, onConfirm, busy, incident = false, warning }: {
  open: boolean; onClose: () => void; onConfirm: (code: string, detail: string) => void;
  busy: boolean; incident?: boolean; warning?: string | undefined;
}) {
  const [code, setCode] = useState("");
  const [detail, setDetail] = useState("");
  const options = incident ? INCIDENT_REASONS : CANCELLATION_REASONS;
  return <Dialog open={open} onOpenChange={(value) => { if (!value && !busy) onClose(); }}>
    <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-lg p-4">
      <DialogHeader>
        <DialogTitle>{incident ? "Signaler une collecte impossible" : "Annuler la déclaration"}</DialogTitle>
        <DialogDescription>{warning ?? "Choisissez le motif correspondant à votre situation."}</DialogDescription>
      </DialogHeader>
      <div role="radiogroup" aria-label="Motif" className="grid gap-2">
        {options.map((r, i) => <Button key={r.id} role="radio" aria-checked={code === r.id} disabled={busy}
          variant={code === r.id ? "secondary" : "outline"} onClick={() => setCode(r.id)}
          className="h-auto min-h-11 justify-start whitespace-normal text-left">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs">{i + 1}</span>{r.label}
        </Button>)}
      </div>
      {code === "other" && <Input aria-label="Précisez votre motif" placeholder="Précisez votre motif" maxLength={300} value={detail} onChange={(e) => setDetail(e.target.value)} />}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" className="min-h-11" onClick={onClose} disabled={busy}>Revenir</Button>
        <Button variant="destructive" className="min-h-11" disabled={busy || !validReason(code, detail, incident)}
          onClick={() => onConfirm(code, code === "other" ? detail.trim() : "")}>{busy ? "Envoi…" : "Confirmer"}</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
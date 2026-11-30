import { usePwaUpdate } from "../pwa/usePwaUpdate";
import "./PwaUpdatePrompt.css";

export function PwaUpdatePrompt() {
  const update = usePwaUpdate();
  if (!update.visible) return null;

  return (
    <aside className="pwa-update-prompt" role="status" aria-live="polite">
      <div>
        <strong>Nueva versión disponible</strong>
        <span>Guarda tus cambios y actualiza cuando estés listo.</span>
        {update.error && <small role="alert">{update.error}</small>}
      </div>
      <div className="pwa-update-actions">
        <button type="button" onClick={update.updateLater} disabled={update.busy}>
          Más tarde
        </button>
        <button
          type="button"
          className="primary"
          onClick={() => void update.updateNow()}
          disabled={update.busy}
        >
          {update.busy ? "Actualizando…" : "Actualizar ahora"}
        </button>
      </div>
    </aside>
  );
}

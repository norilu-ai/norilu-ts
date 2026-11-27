import { useRef, useState } from "react";

export interface InterruptButtonProps {
  /** Pass the cancel function returned by useAgentThread(). */
  cancel: () => Promise<void>;
  disabled?: boolean;
  className?: string;
}

export function InterruptButton({ cancel, disabled, className }: InterruptButtonProps) {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stop = async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      await cancel();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not stop. Try again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  return (
    <span>
      <button
        type="button"
        className={`nrl-button nrl-button--danger${className ? ` ${className}` : ""}`}
        disabled={disabled || busy}
        onClick={() => void stop()}
      >
        {busy ? "Stopping…" : "Stop"}
      </button>
      {error && <span role="alert">{error}</span>}
    </span>
  );
}

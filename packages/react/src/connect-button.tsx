import { useRef, useState } from "react";

export type ConnectButtonProps = {
  provider: string;
  connected?: boolean;
  pending?: boolean;
  className?: string;
} & (
  | { getConnectUrl: () => Promise<{ url: string }>; url?: never }
  | { url: string; getConnectUrl?: never }
);

/** Connect links are minted by the host's backend; browser tokens cannot mint them. */
export function ConnectButton({
  provider,
  connected = false,
  pending = false,
  className,
  getConnectUrl,
  url,
}: ConnectButtonProps) {
  const launching = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const connect = async () => {
    if (launching.current || connected || pending) return;
    launching.current = true;
    setBusy(true);
    setError(null);
    // Open synchronously in the click gesture so async URL minting is not popup-blocked.
    let popup: Window | null = null;
    try {
      popup = window.open("about:blank", "_blank");
      if (popup) popup.opener = null;
      if (!popup) throw new Error("Allow popups, then try connecting again.");
      const target = new URL(getConnectUrl ? (await getConnectUrl()).url : url!);
      if (target.protocol !== "https:" || target.username || target.password)
        throw new Error("Connect links must use HTTPS without embedded credentials.");
      popup.location.replace(target.href);
    } catch (cause) {
      popup?.close();
      setError(
        cause instanceof Error ? cause.message : "Could not open the connection. Try again.",
      );
    } finally {
      launching.current = false;
      setBusy(false);
    }
  };
  return (
    <span className="nrl-connect">
      <button
        type="button"
        className={`nrl-button${className ? ` ${className}` : ""}`}
        disabled={connected || pending || busy}
        onClick={() => void connect()}
      >
        {connected
          ? `${provider} connected`
          : pending || busy
            ? `Connecting ${provider}…`
            : `Connect ${provider}`}
      </button>
      {error && <span role="alert">{error}</span>}
    </span>
  );
}

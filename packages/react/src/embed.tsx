import { useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  resolveNoriluTheme,
  themeToCssVars,
  type ClientOptions,
  type NoriluTheme,
} from "@norilu/client";
import { AgentDrawer } from "./agent-drawer";
import { AgentThread } from "./agent-thread";
import { ApprovalQueue } from "./approval-queue";
import { NoriluProvider, useNorilu } from "./provider";
import css from "./styles.css";

declare const __NORILU_VERSION__: string;

export interface NoriluMountOptions {
  target?: string | HTMLElement;
  getToken: ClientOptions["getToken"];
  baseUrl?: string;
  agentId: string;
  mode: "drawer" | "inline";
  theme?: NoriluTheme;
  approvals?: boolean;
}

function HostTheme({ style }: { style: HTMLStyleElement }) {
  const { theme } = useNorilu();
  useEffect(() => {
    // Tokens are validated by the client. Filter names before serializing CSS rules.
    const variables = Object.entries(themeToCssVars(theme))
      .filter(([name]) => /^--norilu-[a-z0-9-]+$/.test(name))
      .map(([name, value]) => `${name}:${value};`)
      .join("");
    style.textContent = `:host { display: block; color-scheme: ${theme.mode}; ${variables} }`;
  }, [theme, style]);
  return null;
}

/** Credentials are properties/closures only: never attributes, URLs, or browser storage. */
class NoriluElement extends HTMLElement {
  #root?: Root;
  #options?: Omit<NoriluMountOptions, "target">;

  set options(options: Omit<NoriluMountOptions, "target"> | undefined) {
    if (options) {
      if (
        typeof options.getToken !== "function" ||
        !options.agentId ||
        !["drawer", "inline"].includes(options.mode)
      )
        throw new Error("Norilu requires getToken, agentId and mode (drawer or inline).");
      resolveNoriluTheme(options.theme);
    }
    this.dispose();
    this.#options = options;
    if (this.isConnected) this.#render();
  }
  connectedCallback() {
    this.#render();
  }
  disconnectedCallback() {
    this.dispose();
  }
  dispose() {
    this.#options = undefined;
    this.#root?.unmount();
    this.#root = undefined;
    this.shadowRoot?.replaceChildren();
  }
  #render() {
    const options = this.#options;
    if (!options || this.#root) return;
    const shadow = this.shadowRoot ?? this.attachShadow({ mode: "open" });
    const styles = document.createElement("style");
    styles.textContent = css;
    const themeStyle = document.createElement("style");
    const mountPoint = document.createElement("div");
    shadow.append(styles, themeStyle, mountPoint);
    this.#root = createRoot(mountPoint);
    this.#root.render(
      <NoriluProvider
        getToken={options.getToken}
        baseUrl={options.baseUrl}
        theme="space"
        spaceThemeOverrides={options.theme}
      >
        <HostTheme style={themeStyle} />
        {this.localName === "norilu-approvals" ? (
          <ApprovalQueue />
        ) : options.mode === "drawer" ? (
          <AgentDrawer agentId={options.agentId} approvals={options.approvals} />
        ) : (
          <AgentThread agentId={options.agentId} />
        )}
      </NoriluProvider>,
    );
  }
}
if (!customElements.get("norilu-agent")) customElements.define("norilu-agent", NoriluElement);
if (!customElements.get("norilu-approvals"))
  customElements.define("norilu-approvals", class extends NoriluElement {});

function mount({ target, ...options }: NoriluMountOptions): { unmount(): void } {
  const container =
    typeof target === "string" ? document.querySelector(target) : (target ?? document.body);
  if (!container) throw new Error("Norilu mount target was not found.");
  const host = document.createElement("norilu-agent");
  host.options = options;
  container.appendChild(host);
  return {
    unmount() {
      host.dispose();
      host.remove();
    },
  };
}
declare global {
  interface Window {
    Norilu: { version: string; mount: typeof mount };
  }
  interface HTMLElementTagNameMap {
    "norilu-agent": NoriluElement;
    "norilu-approvals": NoriluElement;
  }
}
window.Norilu = { version: __NORILU_VERSION__, mount };

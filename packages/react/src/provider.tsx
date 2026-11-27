import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  createNoriluClient,
  isAllowedFontStylesheetUrl,
  resolveNoriluTheme,
  themeToCssVars,
  type ClientOptions,
  type NoriluClient,
  type NoriluTheme,
  type ResolvedNoriluTheme,
} from "@norilu/client";

export interface NoriluContextValue {
  client: NoriluClient;
  theme: ResolvedNoriluTheme;
  scopeKey: string;
}

const NoriluContext = createContext<NoriluContextValue | null>(null);

export interface NoriluProviderProps {
  /** Returns a short-lived scoped `nrl_bt_...` browser token from your backend. */
  getToken: ClientOptions["getToken"];
  baseUrl?: string;
  transport?: ClientOptions["transport"];
  /** Change this key whenever the signed-in user or active tenant/space switches to dispose prior state. */
  scopeKey?: string;
  /**
   * Platform-agnostic JSON theme overrides mapped to `--norilu-*` CSS custom properties,
   * or `"space"` to fetch the workspace/agent theme from `GET /api/embed/v1/theme`.
   */
  theme?: NoriluTheme | "space";
  /** Optional SSR/initial theme used while `theme="space"` fetches from Norilu (zero FOUC). */
  initialSpaceTheme?: NoriluTheme;
  /** Local overrides layered above a fetched Space Theme. */
  spaceThemeOverrides?: NoriluTheme;
  /** Optional callback when `theme="space"` fails to load (provider safely retains defaults). */
  onThemeError?: (error: unknown) => void;
  /** Explicit color scheme override (defaults to `"light"` during SSR, matches `prefers-color-scheme` in browser). */
  colorScheme?: "light" | "dark";
  className?: string;
  children: ReactNode;
}

export function NoriluProvider({
  getToken,
  baseUrl,
  transport,
  scopeKey = "default",
  theme,
  initialSpaceTheme,
  spaceThemeOverrides,
  onThemeError,
  colorScheme,
  className,
  children,
}: NoriluProviderProps) {
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const onThemeErrorRef = useRef(onThemeError);
  onThemeErrorRef.current = onThemeError;

  const [systemScheme, setSystemScheme] = useState<"light" | "dark">(colorScheme ?? "light");
  const [loadedSpaceTheme, setLoadedSpaceTheme] = useState<NoriluTheme | undefined>(
    initialSpaceTheme,
  );

  useEffect(() => {
    if (colorScheme || typeof window === "undefined" || !window.matchMedia) return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemScheme(media.matches ? "dark" : "light");
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [colorScheme]);

  const client = useMemo(
    () =>
      createNoriluClient({
        getToken: () => getTokenRef.current(),
        baseUrl,
        transport,
      }),
    [baseUrl, transport, scopeKey],
  );

  useEffect(() => () => client.dispose(), [client]);

  useEffect(() => {
    if (theme !== "space") {
      setLoadedSpaceTheme(undefined);
      return;
    }
    setLoadedSpaceTheme(initialSpaceTheme);
    let cancelled = false;
    client
      .getTheme()
      .then((fetched) => {
        if (!cancelled) setLoadedSpaceTheme(fetched);
      })
      .catch((error) => {
        if (!cancelled) onThemeErrorRef.current?.(error);
      });
    return () => {
      cancelled = true;
    };
  }, [client, theme, initialSpaceTheme]);

  const resolvedTheme = useMemo(
    () =>
      theme === "space"
        ? resolveNoriluTheme(spaceThemeOverrides, loadedSpaceTheme, colorScheme ?? systemScheme)
        : resolveNoriluTheme(theme, undefined, colorScheme ?? systemScheme),
    [theme, loadedSpaceTheme, spaceThemeOverrides, colorScheme, systemScheme],
  );

  const fontUrl = resolvedTheme.typography.fontStylesheetUrl;
  useEffect(() => {
    if (!fontUrl || typeof document === "undefined" || !isAllowedFontStylesheetUrl(fontUrl)) return;
    const existing = Array.from(
      document.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
    ).some((link) => link.href === new URL(fontUrl).href);
    if (existing) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = fontUrl;
    document.head.appendChild(link);
  }, [fontUrl]);

  const cssVars = useMemo(() => themeToCssVars(resolvedTheme) as CSSProperties, [resolvedTheme]);
  const value = useMemo<NoriluContextValue>(
    () => ({ client, theme: resolvedTheme, scopeKey }),
    [client, resolvedTheme, scopeKey],
  );

  return (
    <NoriluContext.Provider value={value}>
      <div
        className={className ? `nrl-root ${className}` : "nrl-root"}
        data-norilu-mode={resolvedTheme.mode}
        style={cssVars}
      >
        {children}
      </div>
    </NoriluContext.Provider>
  );
}

export function useNorilu(): NoriluContextValue {
  const context = useContext(NoriluContext);
  if (!context) throw new Error("useNorilu must be used inside a <NoriluProvider>.");
  return context;
}

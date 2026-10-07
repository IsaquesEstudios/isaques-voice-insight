// Detecta quando a aba está rodando uma versão antiga do app (após uma
// publicação) e recarrega a página uma única vez a cada 30s.
const KEY = "omniasyn:stale-reload";
const PADRAO =
  /Invalid server function ID|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk .* failed/i;

export function isStaleVersionError(e: unknown): boolean {
  const msg = String((e as Error)?.message ?? e ?? "");
  return PADRAO.test(msg);
}

export function reloadStaleVersion(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const ultimo = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - ultimo < 30_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
  window.location.reload();
  return true;
}

let instalado = false;
export function installStaleVersionGuard() {
  if (instalado || typeof window === "undefined") return;
  instalado = true;
  window.addEventListener("vite:preloadError", (ev) => {
    ev.preventDefault();
    reloadStaleVersion();
  });
  window.addEventListener("error", (ev) => {
    if (isStaleVersionError(ev.error ?? ev.message)) reloadStaleVersion();
  });
  window.addEventListener("unhandledrejection", (ev) => {
    if (isStaleVersionError(ev.reason)) reloadStaleVersion();
  });
}

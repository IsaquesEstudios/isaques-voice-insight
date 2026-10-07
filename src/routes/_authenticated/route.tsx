import { createFileRoute, redirect, Outlet } from "@tanstack/react-router";
import { getPublicSupabaseConfig } from "@/integrations/supabase/config.functions";
import { getSupabaseBrowser, initSupabaseBrowser } from "@/integrations/supabase/browser";

async function ensureSupabaseBrowser() {
  try {
    return getSupabaseBrowser();
  } catch {
    const cfg = await getPublicSupabaseConfig();
    return initSupabaseBrowser(cfg.url, cfg.anonKey);
  }
}

export const Route = createFileRoute("/_authenticated")({
  // Session lives in browser localStorage — skip SSR gating to avoid loops.
  ssr: false,
  beforeLoad: async () => {
    // Falhas ao inicializar o cliente (ex.: server fn retornando Response)
    // não podem virar "Uncaught undefined" / tela branca — mandamos ao login.
    let user;
    try {
      const supabase = await ensureSupabaseBrowser();
      // getSession() lê do localStorage (instantâneo); getUser() faria rede a cada navegação.
      const { data: sessionData } = await supabase.auth.getSession();
      user = sessionData.session?.user;
    } catch (e) {
      console.error("auth bootstrap failed", e);
      // Cópia antiga do app em cache (ID de server function desatualizado):
      // recarrega uma única vez para buscar a versão atual.
      const msg = String((e as Error)?.message ?? e);
      if (/Invalid server function ID/i.test(msg)) {
        if (recarregarVersaoAntiga()) return new Promise<never>(() => {});
      }
      throw redirect({ to: "/" });
    }
    if (!user) {
      throw redirect({ to: "/" });
    }

    return { user };
  },
  component: () => <Outlet />,
  errorComponent: ({ error }) => {
    if (/Invalid server function ID/i.test(String((error as Error)?.message ?? error))) recarregarVersaoAntiga();
    return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background px-6 text-center">
      <p className="text-sm text-muted-foreground">
        Não foi possível carregar esta página. Tente novamente.
      </p>
      <button
        onClick={() => window.location.reload()}
        className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
      >
        Recarregar
      </button>
    </div>
    );
  },
});

// Recarrega no máximo uma vez a cada 30s quando a aba está com uma versão antiga do app.
function recarregarVersaoAntiga() {
  const key = "omniasyn:stale-reload";
  const ultimo = Number(sessionStorage.getItem(key) ?? 0);
  if (Date.now() - ultimo < 30_000) return false;
  sessionStorage.setItem(key, String(Date.now()));
  window.location.reload();
  return true;
}



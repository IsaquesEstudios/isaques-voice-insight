import { useEffect } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { persistQueryClient } from "@tanstack/react-query-persist-client";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { getSupabaseBrowser } from "@/integrations/supabase/browser";

const CACHE_KEY = "voice-panel-query-cache";
const OWNER_KEY = "voice-panel-query-cache-owner";

/** Apaga o cache se ele pertencer a outra conta; registra o novo dono. */
export function ensureCacheOwner(queryClient: QueryClient, userId: string | null) {
  if (typeof window === "undefined") return;
  const dono = window.localStorage.getItem(OWNER_KEY);
  if (!userId || dono !== userId) {
    queryClient.clear();
    window.localStorage.removeItem(CACHE_KEY);
  }
  if (userId) window.localStorage.setItem(OWNER_KEY, userId);
  else window.localStorage.removeItem(OWNER_KEY);
}

/**
 * Persists the React Query cache in localStorage so returning to a page
 * (or reloading the app) renders instantly from cache while data refreshes
 * in the background.
 */
export function useQueryCachePersistence(queryClient: QueryClient) {
  useEffect(() => {
    if (typeof window === "undefined") return;

    let unsubscribe: (() => void) | undefined;
    let cancelado = false;
    (async () => {
    let userId: string | null = null;
    try {
      const { data } = await getSupabaseBrowser().auth.getSession();
      userId = data.session?.user.id ?? null;
    } catch {
      userId = null;
    }
    if (cancelado) return;
    ensureCacheOwner(queryClient, userId);
    const persister = createSyncStoragePersister({
      storage: window.localStorage,
      key: CACHE_KEY,
      throttleTime: 1000,
    });

    const [unsub] = persistQueryClient({
      queryClient,
      persister,
      maxAge: 24 * 60 * 60 * 1000,
      // Bump to discard caches saved with an older data shape.
      buster: "v3",
      dehydrateOptions: {
        shouldDehydrateQuery: (query) =>
          query.state.status === "success" &&
          // never persist blobs / object URLs (recordings, audio proxies)
          !JSON.stringify(query.queryKey).includes("recording") &&
          // paginated chat lists change shape; always fetch fresh
          query.queryKey[0] !== "whatsapp-mensagens" &&
          query.queryKey[0] !== "whatsapp-conversas",
      },
    });

    unsubscribe = unsub;
    })();
    return () => {
      cancelado = true;
      unsubscribe?.();
    };
  }, [queryClient]);
}

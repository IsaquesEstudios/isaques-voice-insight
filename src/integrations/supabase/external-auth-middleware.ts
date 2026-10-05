// Middleware de autenticação apontando para o Supabase externo (MY_SUPABASE_*).
import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types";

function isNewSupabaseApiKey(value: string): boolean {
  return value.startsWith("sb_publishable_") || value.startsWith("sb_secret_");
}

function createSupabaseFetch(supabaseKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );

    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }

    if (isNewSupabaseApiKey(supabaseKey) && headers.get("Authorization") === `Bearer ${supabaseKey}`) {
      headers.delete("Authorization");
    }

    headers.set("apikey", supabaseKey);
    return fetch(input, { ...init, headers });
  };
}

export const requireSupabaseAuth = createMiddleware({ type: "function" }).server(
  async ({ next }) => {
    const SUPABASE_URL = process.env.MY_SUPABASE_URL;
    const SUPABASE_ANON_KEY = process.env.MY_SUPABASE_ANON_KEY;

    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
      throw new Error("Configuração do banco de dados ausente (MY_SUPABASE_URL/MY_SUPABASE_ANON_KEY).");
    }

    const request = getRequest();
    const authHeader = request?.headers?.get("authorization");

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new Error("Unauthorized: No authorization header provided");
    }

    const token = authHeader.replace("Bearer ", "");
    if (!token || token.split(".").length !== 3) {
      throw new Error("Unauthorized: Invalid token");
    }

    const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: {
        fetch: createSupabaseFetch(SUPABASE_ANON_KEY),
        headers: { Authorization: `Bearer ${token}` },
      },
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    });

    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user?.id) {
      throw new Error("Unauthorized: Invalid token");
    }

    // Colaborador: passa a operar com os dados da conta do administrador.
    let ownerId = data.user.id;
    let membro: { nome: string; funcao: string; permissoes: string[] } | null = null;
    try {
      const { supabaseAdmin } = await import("./admin.server");
      const { data: m } = await supabaseAdmin
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .from("equipe_membros" as any)
        .select("owner_id, nome, funcao, permissoes, ativo")
        .eq("member_user_id", data.user.id)
        .maybeSingle();
      const row = m as unknown as { owner_id: string; nome: string; funcao: string; permissoes: string[]; ativo: boolean } | null;
      if (row) {
        if (!row.ativo) throw new Error("Unauthorized: Acesso do colaborador desativado");
        ownerId = row.owner_id;
        membro = { nome: row.nome, funcao: row.funcao, permissoes: row.permissoes ?? [] };
      }
    } catch (e) {
      if (e instanceof Error && e.message.startsWith("Unauthorized")) throw e;
      // Tabela de equipe ainda não criada: segue como dono da conta.
    }

    return next({
      context: {
        supabase,
        userId: ownerId,
        authUserId: data.user.id,
        // Colaborador marcado como administrador tem os mesmos poderes do dono (menos remover o dono).
        isOwner: !membro || membro.permissoes.includes("admin"),
        isPrincipal: !membro,
        memberName: membro?.nome ?? null,
        memberRole: membro?.funcao ?? null,
        memberPermissions: membro?.permissoes ?? null,
        claims: { sub: data.user.id, email: data.user.email } as Record<string, unknown>,
      },
    });
  },
);

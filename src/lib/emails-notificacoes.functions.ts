import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";

import { resolverEmailDestino } from "./emails-notificacoes";

export type EmailDestino = { email: string; nome: string };

/** E-mail de cadastro do dono da conta — destino das notificações. */
export const getEmailDestino = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<EmailDestino> => {
    const { supabase, claims, userId, authUserId } = context;
    const ehDono = userId === authUserId;

    let emailPerfil: string | null = null;
    let nome = "";
    try {
      const { data } = await supabase
        .from("profiles")
        .select("email, full_name")
        .eq("id", userId)
        .maybeSingle();
      emailPerfil = (data as { email?: string | null } | null)?.email ?? null;
      nome = (data as { full_name?: string | null } | null)?.full_name ?? "";
    } catch {
      // Perfil indisponível: a tela mostra o aviso de e-mail não cadastrado.
    }

    return {
      email: resolverEmailDestino({
        emailPerfil,
        emailLogin: (claims as { email?: string } | null)?.email ?? "",
        ehDono,
      }),
      nome,
    };
  });

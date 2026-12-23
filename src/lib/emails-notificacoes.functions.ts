import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { exigirPagina } from "@/lib/permissao-middleware";

import { resolverEmailDestino } from "./emails-notificacoes";

export type EmailDestino = { email: string; nome: string };

/** E-mail de cadastro do dono da conta — destino das notificações. */
export const getEmailDestino = createServerFn({ method: "GET" })
  .middleware([exigirPagina(["/emails", "/assistentes"])])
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

/** Avisos por e-mail ligados e desligados nesta conta. */
export const obterPreferenciasEmail = createServerFn({ method: "GET" })
  .middleware([exigirPagina("/emails")])
  .handler(async ({ context }) => {
    const { lerPreferencias } = await import("./emails-conta.server");
    return lerPreferencias(context.userId);
  });

export const salvarPreferenciasEmail = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/emails")])
  .inputValidator((d: unknown) => z.object({ reuniao: z.boolean(), metricas: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const { gravarPreferencias } = await import("./emails-conta.server");
    await gravarPreferencias(context.userId, data);
    return { ok: true as const };
  });

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";
import { normalizarPermissoes } from "@/lib/equipe";

export type MembroEquipe = {
  id: string;
  nome: string;
  funcao: string;
  email: string | null;
  telefone: string | null;
  permissoes: string[];
  ativo: boolean;
  tem_acesso: boolean;
  avaliacao_media: number | null;
  avaliacao_total: number;
  created_at: string;
};

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/admin.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return supabaseAdmin as any;
}

function exigirAdmin(context: { isOwner?: boolean }) {
  if (!context.isOwner) throw new Error("Somente o administrador da conta pode gerenciar a equipe.");
}

/** Quem está logado e o que pode ver. */
export const getMeuAcesso = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => ({
    isOwner: context.isOwner,
    nome: context.memberName,
    funcao: context.memberRole,
    permissoes: normalizarPermissoes(context.memberPermissions ?? []),
  }));

export const listarEquipe = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    exigirAdmin(context);
    const { data, error } = await (await db())
      .from("equipe_membros")
      .select("id, nome, funcao, email, telefone, permissoes, ativo, member_user_id, created_at")
      .eq("owner_id", context.userId)
      .order("created_at", { ascending: true });
    if (error) {
      if (/equipe_membros/.test(error.message)) return { pendenteSql: true as const, itens: [] as MembroEquipe[] };
      throw new Error(error.message);
    }
    const banco = await db();
    const { data: notas } = await banco
      .from("whatsapp_avaliacoes")
      .select("membro_id, nota")
      .eq("user_id", context.userId);
    const soma = new Map<string, { s: number; n: number }>();
    for (const r of (notas ?? []) as { membro_id: string | null; nota: number }[]) {
      if (!r.membro_id) continue;
      const a = soma.get(r.membro_id) ?? { s: 0, n: 0 };
      a.s += r.nota; a.n += 1; soma.set(r.membro_id, a);
    }
    const itens = ((data ?? []) as (MembroEquipe & { member_user_id: string | null })[]).map(
      ({ member_user_id, ...m }) => {
        const a = soma.get(m.id);
        return {
          ...m,
          permissoes: normalizarPermissoes(m.permissoes ?? []),
          tem_acesso: Boolean(member_user_id),
          avaliacao_media: a ? Math.round((a.s / a.n) * 10) / 10 : null,
          avaliacao_total: a?.n ?? 0,
        };
      },
    );
    return { pendenteSql: false as const, itens };
  });

const membroSchema = z.object({
  id: z.string().uuid().nullable(),
  nome: z.string().trim().min(2, "Informe o nome.").max(120),
  funcao: z.string().trim().min(2, "Informe a função.").max(80),
  email: z.union([z.string().trim().email("E-mail inválido."), z.literal("")]).optional(),
  telefone: z.string().trim().max(20).optional(),
  permissoes: z.array(z.string().max(60)).max(50).transform(normalizarPermissoes),
  ativo: z.boolean().default(true),
  redirectTo: z.string().url().optional(),
});

export const salvarMembroEquipe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => membroSchema.parse(input))
  .handler(async ({ data, context }) => {
    exigirAdmin(context);
    const banco = await db();
    const email = data.email ? data.email.toLowerCase() : null;
    const telefone = data.telefone ? data.telefone.replace(/\D/g, "") || null : null;

    let atual: { id: string; email: string | null; member_user_id: string | null } | null = null;
    if (data.id) {
      const { data: m } = await banco
        .from("equipe_membros")
        .select("id, email, member_user_id")
        .eq("id", data.id)
        .eq("owner_id", context.userId)
        .maybeSingle();
      if (!m) throw new Error("Colaborador não encontrado.");
      atual = m;
    }

    // Com e-mail, o colaborador recebe um convite para criar a senha e entrar no painel.
    let memberUserId = atual?.member_user_id ?? null;
    let convidado = false;
    let linkConvite: string | null = null;
    if (email && !memberUserId) {
      const { data: convite, error } = await banco.auth.admin.inviteUserByEmail(email, {
        redirectTo: data.redirectTo,
      });
      const msg = error ? String(error.message ?? "") : "";
      if (error && /already|registered|exists/i.test(msg)) {
        throw new Error("Este e-mail já tem uma conta no painel. Use outro e-mail para o colaborador.");
      }
      if (error) {
        // O envio de e-mail falhou (ex.: servidor de e-mail do banco não configurado ou limite atingido).
        // Gera o link de convite para o administrador repassar manualmente.
        console.error("inviteUserByEmail falhou", { status: (error as { status?: number }).status, code: (error as { code?: string }).code, msg });
        const { data: gerado, error: erroLink } = await banco.auth.admin.generateLink({
          type: "invite",
          email,
          options: { redirectTo: data.redirectTo },
        });
        if (erroLink || !gerado?.user) {
          const det = String(erroLink?.message || msg || "").replace(/^\{\}$/, "");
          throw new Error(`Não foi possível criar o acesso do colaborador${det ? `: ${det}` : ". O banco recusou criar o login (erro interno ao salvar o novo usuário)."}`);
        }
        memberUserId = gerado.user.id;
        linkConvite = gerado.properties?.action_link ?? null;
      } else {
        memberUserId = convite.user?.id ?? null;
      }
      convidado = true;
    }

    const registro = {
      owner_id: context.userId,
      nome: data.nome,
      funcao: data.funcao,
      email,
      telefone,
      permissoes: data.permissoes,
      ativo: data.ativo,
      member_user_id: memberUserId,
    };
    const { error } = data.id
      ? await banco.from("equipe_membros").update(registro).eq("id", data.id).eq("owner_id", context.userId)
      : await banco.from("equipe_membros").insert(registro);
    if (error) throw new Error(`Não foi possível salvar: ${error.message}`);
    return { ok: true as const, convidado: convidado && !linkConvite, linkConvite };
  });

export const excluirMembroEquipe = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    exigirAdmin(context);
    const banco = await db();
    const { data: m } = await banco
      .from("equipe_membros")
      .select("member_user_id")
      .eq("id", data.id)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (!m) throw new Error("Colaborador não encontrado.");
    const { error } = await banco.from("equipe_membros").delete().eq("id", data.id).eq("owner_id", context.userId);
    if (error) throw new Error(error.message);
    // Remove também o login do colaborador.
    if (m.member_user_id) await banco.auth.admin.deleteUser(m.member_user_id).catch(() => null);
    return { ok: true as const };
  });

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";
import { requireAcesso } from "@/lib/acesso-middleware";
import { normalizarPermissoes } from "@/lib/equipe";
import { contatoEquipeSchema, linkConviteEquipe } from "./equipe-convite";

export type MembroEquipe = {
  id: string;
  nome: string;
  funcao: string;
  email: string | null;
  telefone: string | null;
  permissoes: string[];
  ativo: boolean;
  assinar_nome: boolean;
  tem_acesso: boolean;
  aguardando_ativacao: boolean;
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
    isPrincipal: context.isPrincipal,
    nome: context.memberName,
    funcao: context.memberRole,
    permissoes: normalizarPermissoes(context.memberPermissions ?? []),
  }));

export const listarEquipe = createServerFn({ method: "GET" })
  .middleware([requireAcesso])
  .handler(async ({ context }) => {
    exigirAdmin(context);
    const campos = "id, nome, funcao, email, telefone, permissoes, ativo, member_user_id, created_at";
    const consultar = async (c: string) => (await db()).from("equipe_membros").select(c).eq("owner_id", context.userId).order("created_at", { ascending: true });
    let { data, error } = await consultar(`${campos}, assinar_nome`);
    // Coluna da opção de nome ainda não criada: lista sem ela (vale como ativa).
    if (error && /assinar_nome/.test(error.message ?? "")) ({ data, error } = await consultar(campos));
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
    const linhas = (data ?? []) as (MembroEquipe & { member_user_id: string | null })[];
    // Pending activation = the invited login has not confirmed its link yet.
    const pendentes = new Set<string>();
    await Promise.all(linhas.map(async (m) => {
      if (!m.member_user_id) return;
      try {
        const { data: u } = await banco.auth.admin.getUserById(m.member_user_id);
        if (u?.user && !u.user.email_confirmed_at) pendentes.add(m.id);
      } catch { /* unknown status is shown as active access */ }
    }));
    const itens = linhas.map(
      ({ member_user_id, ...m }) => {
        const a = soma.get(m.id);
        return {
          ...m,
          permissoes: normalizarPermissoes(m.permissoes ?? []),
          assinar_nome: m.assinar_nome !== false,
          tem_acesso: Boolean(member_user_id),
          aguardando_ativacao: pendentes.has(m.id),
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
  email: contatoEquipeSchema.shape.email,
  telefone: contatoEquipeSchema.shape.telefone,
  permissoes: z.array(z.string().max(60)).max(50).transform(normalizarPermissoes),
  ativo: z.boolean().default(true),
  assinarNome: z.boolean().default(true),
});

export const salvarMembroEquipe = createServerFn({ method: "POST" })
  .middleware([requireAcesso])
  .inputValidator((input: unknown) => membroSchema.parse(input))
  .handler(async ({ data, context }) => {
    exigirAdmin(context);
    const banco = await db();
    const email = data.email;
    const telefone = data.telefone;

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

    if (atual?.member_user_id && atual.email?.toLowerCase() !== email) throw new Error("O e-mail do acesso existente não pode ser alterado aqui.");
    let memberUserId = atual?.member_user_id ?? null;
    let convite: { link: string; email: string; telefone: string; nome: string; id: string } | null = null;
    if (!memberUserId) {
      const { data: criado, error } = await banco.auth.admin.generateLink({ type: "invite", email, options: { data: { full_name: data.nome } } });
      if (error || !criado?.user || !criado.properties?.hashed_token) throw new Error("Não foi possível criar o convite. Confira se o e-mail já possui outra conta no painel.");
      memberUserId = criado.user.id;
      convite = { link: linkConviteEquipe("https://app.omniasyn.com", criado.properties.hashed_token, "invite"), email, telefone: data.telefone, nome: data.nome, id: data.id ?? crypto.randomUUID() };
    }

    const registro = {
      ...(convite ? { id: convite.id } : {}),
      owner_id: context.userId,
      nome: data.nome,
      funcao: data.funcao,
      email,
      telefone,
      permissoes: data.permissoes,
      ativo: data.ativo,
      member_user_id: memberUserId,
    };
    const gravar = (r: Record<string, unknown>) => data.id
      ? banco.from("equipe_membros").update(r).eq("id", data.id).eq("owner_id", context.userId)
      : banco.from("equipe_membros").insert(r);
    let { error } = await gravar({ ...registro, assinar_nome: data.assinarNome });
    if (error && /assinar_nome/.test(error.message ?? "")) {
      // Sem a coluna, o nome no topo já vale como ativo; só desligar exige a atualização do banco.
      if (!data.assinarNome) {
        if (convite) await banco.auth.admin.deleteUser(memberUserId);
        throw new Error("Para desligar o nome no topo das mensagens, rode no banco externo o SQL docs/migrations/20261210_equipe_assinar_nome.sql.");
      }
      ({ error } = await gravar(registro));
    }
    if (error) {
      if (convite) await banco.auth.admin.deleteUser(memberUserId);
      throw new Error(`Não foi possível salvar: ${error.message}`);
    }
    return { ok: true as const, convite };
  });

export const excluirMembroEquipe = createServerFn({ method: "POST" })
  .middleware([requireAcesso])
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

export const gerarConviteEquipe = createServerFn({ method: "POST" })
  .middleware([requireAcesso])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), phoneNumberId: z.string().optional(), enviarEmail: z.boolean().optional() }).parse(input))
  .handler(async ({ data, context }) => {
    exigirAdmin(context);
    const banco = await db();
    const { data: membro, error } = await banco.from("equipe_membros").select("id, nome, email, telefone, member_user_id, ativo").eq("id", data.id).eq("owner_id", context.userId).maybeSingle();
    if (error || !membro?.member_user_id || !membro.ativo) throw new Error("Colaborador sem acesso ativo. Edite o cadastro para ativar o acesso.");
    const contato = contatoEquipeSchema.parse(membro);
    // Verify the linked identity before generating any credential.
    const { data: usuario, error: erroUsuario } = await banco.auth.admin.getUserById(membro.member_user_id);
    if (erroUsuario || usuario?.user?.email?.toLowerCase() !== contato.email) throw new Error("O e-mail não corresponde ao acesso deste colaborador.");
    let numero: { phone_number_id: string; waba_id: string } | null = null;
    let token: string | null = null;
    if (data.phoneNumberId) {
      const { data: n, error: ne } = await banco.from("whatsapp_numeros").select("phone_number_id, waba_id").eq("user_id", context.userId).eq("phone_number_id", data.phoneNumberId).maybeSingle();
      if (ne || !n) throw new Error("Selecione um WhatsApp da sua conta.");
      numero = n;
      const { data: conta, error: ce } = await banco.from("whatsapp_accounts").select("access_token").eq("user_id", context.userId).eq("waba_id", n.waba_id).maybeSingle();
      if (ce || !conta?.access_token) throw new Error("Conecte o WhatsApp novamente.");
      token = conta.access_token;
      const { modeloConvite } = await import("./equipe-convite.server");
      if (await modeloConvite(conta.access_token, n.waba_id, false) !== "APPROVED") throw new Error("Aguarde a aprovação do template de convite pela Meta.");
    }
    const tipo = usuario.user.email_confirmed_at ? "recovery" as const : "invite" as const;
    const { data: gerado, error: ge } = await banco.auth.admin.generateLink({ type: tipo, email: contato.email });
    if (ge || !gerado?.properties?.hashed_token || gerado.user?.id !== membro.member_user_id) throw new Error("Não foi possível gerar um novo link de acesso.");
    const link = linkConviteEquipe("https://app.omniasyn.com", gerado.properties.hashed_token, tipo);
    if (numero && token) {
      const { enviarConviteMeta } = await import("./equipe-convite.server");
      const messageId = await enviarConviteMeta(token, numero.phone_number_id, numero.waba_id, contato.telefone, membro.nome, link);
      // Store only an acknowledgement, never a bearer invitation token in the chat history.
      const { registrarNoChat } = await import("./whatsapp-disparos.server");
      await registrarNoChat({ userId: context.userId, phoneNumberId: numero.phone_number_id, telefone: contato.telefone, nome: membro.nome, texto: "Convite pessoal de acesso à equipe enviado pelo WhatsApp.", waMessageId: messageId });
    }
    let enviadoEmail: "enviado" | "bloqueado" | null = null;
    if (data.enviarEmail) {
      const { sendTemplateEmail } = await import("./email-templates/send-email");
      // Never log the error payload: it may echo the secret activation URL.
      const r = await sendTemplateEmail("convite-equipe", contato.email, { templateData: { nome: membro.nome, email: contato.email, link } })
        .catch(() => { throw new Error("Não foi possível enviar o e-mail agora. Tente novamente em instantes ou copie o link."); });
      enviadoEmail = r.sent ? "enviado" : "bloqueado";
    }
    return { id: membro.id as string, nome: membro.nome as string, ...contato, link, enviadoWhatsapp: Boolean(numero), enviadoEmail };
  });

export const modelosConviteEquipe = createServerFn({ method: "POST" })
  .middleware([requireAcesso])
  .handler(async ({ context }) => {
    exigirAdmin(context);
    const banco = await db();
    const { data: numeros, error } = await banco.from("whatsapp_numeros").select("phone_number_id, waba_id, nome, display_phone_number").eq("user_id", context.userId);
    if (error) throw new Error("Não foi possível consultar os números do WhatsApp.");
    const { data: contas, error: ce } = await banco.from("whatsapp_accounts").select("waba_id, access_token").eq("user_id", context.userId);
    if (ce) throw new Error("Não foi possível consultar a conexão do WhatsApp.");
    const { modeloConvite } = await import("./equipe-convite.server");
    const estados = new Map<string, string>();
    for (const conta of contas ?? []) {
      if (!conta.access_token) continue;
      try { estados.set(conta.waba_id, await modeloConvite(conta.access_token, conta.waba_id, true)); }
      catch { estados.set(conta.waba_id, "ERRO"); }
    }
    const lista = (numeros ?? []) as { phone_number_id: string; waba_id: string; nome: string | null; display_phone_number: string | null }[];
    return lista.map((n) => ({ id: n.phone_number_id, nome: n.nome || n.display_phone_number || n.phone_number_id, status: estados.get(n.waba_id) ?? "SEM_CONEXAO" }));
  });

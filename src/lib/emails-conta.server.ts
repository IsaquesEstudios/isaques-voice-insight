// E-mails da tela "E-mails": reunião marcada e resumo semanal, sempre para o dono da conta.
import { chatDb } from "@/integrations/supabase/chat-db.server";
import { partesLembrete } from "./agenda-ia";
import { sendTemplateEmail } from "./email-templates/send-email";
import { NOTIFICACOES_EMAIL, resolverEmailDestino, type NotificacaoEmailId } from "./emails-notificacoes";
import { rotuloSemana, semanaPassada } from "./semana";

export type PreferenciasEmail = Record<NotificacaoEmailId, boolean>;

/** `salvo` indica se a conta já escolheu alguma vez; sem escolha, vale o padrão da tela. */
export async function lerPreferencias(userId: string): Promise<{ salvo: boolean; valores: PreferenciasEmail }> {
  const { data, error } = await chatDb.from("email_preferencias").select("reuniao, metricas").eq("user_id", userId).maybeSingle<PreferenciasEmail>();
  if (error) throw new Error("Não foi possível consultar os avisos por e-mail.");
  const padrao = Object.fromEntries(NOTIFICACOES_EMAIL.map((n) => [n.id, n.padrao])) as PreferenciasEmail;
  return { salvo: !!data, valores: data ?? padrao };
}

export async function gravarPreferencias(userId: string, valores: PreferenciasEmail) {
  const { error } = await chatDb.from("email_preferencias")
    .upsert({ user_id: userId, reuniao: valores.reuniao, metricas: valores.metricas, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw new Error("Não foi possível salvar o aviso por e-mail. Tente novamente.");
}

/** Mesmo destino mostrado na tela: e-mail do perfil do dono ou, na falta, o do login dele. */
async function emailDoDono(userId: string) {
  const [perfil, login] = await Promise.all([
    chatDb.from("profiles").select("email").eq("id", userId).maybeSingle<{ email: string | null }>(),
    chatDb.auth.admin.getUserById(userId),
  ]);
  return resolverEmailDestino({ emailPerfil: perfil.data?.email ?? null, emailLogin: login.data?.user?.email ?? null, ehDono: true });
}

type ReuniaoMarcada = { userId: string; inicio: Date; nome: string; canal: string; contato: string; telefone: string; email: string; agente: string | null; confirmar: boolean };

/** Avisa o dono que a IA marcou uma reunião. Nunca lança erro: o agendamento não depende do e-mail. */
export async function avisarReuniaoMarcada(r: ReuniaoMarcada) {
  try {
    if (!(await lerPreferencias(r.userId)).valores.reuniao) return false;
    const para = await emailDoDono(r.userId);
    if (!para) return false;
    const [dia, hora] = partesLembrete(r.inicio);
    const res = await sendTemplateEmail("reuniao-marcada", para, {
      templateData: { nome: r.nome, dia, hora, canal: r.canal, contato: r.contato, telefone: r.telefone, email: r.email, agente: r.agente ?? "", confirmar: r.confirmar },
    });
    return res.sent;
  } catch (e) {
    console.error("aviso reuniao marcada", e instanceof Error ? e.message : "falha");
    return false;
  }
}

/** Toda segunda, das 8h às 20h, manda o resumo da semana anterior. Poucas contas por rodada. */
export async function enviarResumosSemanais(agora = new Date(), limite = 5) {
  const { semana, inicio, fim, horaDoResumo } = semanaPassada(agora);
  if (!horaDoResumo) return 0;
  const { automacaoLiberada } = await import("./acesso.server");
  let enviados = 0;
  for (let i = 0; i < limite; i++) {
    const { data: userId, error } = await chatDb.rpc("metricas_reservar", { p_semana: semana, p_inicio: inicio, p_fim: fim });
    if (error || !userId) break;
    const marcar = (status: string) => chatDb.from("metricas_envios")
      .update({ status, atualizado_em: new Date().toISOString() }).eq("user_id", userId).eq("semana", semana);
    try {
      const para = (await automacaoLiberada(userId)) ? await emailDoDono(userId) : "";
      if (!para) { await marcar("ignorado"); continue; }
      const contar = async (tabela: string, coluna: string) => {
        const r = await chatDb.from(tabela).select("user_id", { count: "exact", head: true }).eq("user_id", userId).gte(coluna, inicio).lt(coluna, fim);
        if (r.error) throw new Error(r.error.message);
        return r.count ?? 0;
      };
      const [whatsapp, leads, reunioes, ia] = await Promise.all([
        chatDb.rpc("painel_whatsapp", { p_user_id: userId, p_desde: inicio, p_ate: fim }),
        contar("leads", "created_at"),
        contar("reunioes_clientes", "created_at"),
        chatDb.from("whatsapp_ai_runs").select("user_id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "completed").gte("created_at", inicio).lt("created_at", fim),
      ]);
      if (whatsapp.error || ia.error) throw new Error("totais indisponíveis");
      const t = whatsapp.data as { mensagens: number; recebidas: number };
      await sendTemplateEmail("resumo-semanal", para, {
        templateData: { periodo: rotuloSemana(semana), recebidas: t.recebidas, enviadas: t.mensagens - t.recebidas, respostasIa: ia.count ?? 0, leads, reunioes },
        idempotencyKey: `resumo-semanal-${userId}-${semana}`,
      });
      await marcar("enviado");
      enviados++;
    } catch (e) {
      console.error("resumo semanal", e instanceof Error ? e.message : "falha");
      await marcar("falhou");
    }
  }
  return enviados;
}

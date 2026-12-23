// Atendimento humano no WhatsApp: pausa da IA quando a equipe responde e retorno quando ela finaliza.
import type { SupabaseClient } from "@supabase/supabase-js";
import { pausaPelaEquipe, silencioCumprido, type ControleAtual } from "./entrada-whatsapp";

const CONTROLES = "whatsapp_ai_conversation_controls";

/** Mensagem de finalização do assistente; coluna ausente ou falha de leitura vale como não configurada. */
export async function carregarMensagemFinalizacao(db: SupabaseClient, userId: string, agentId: string | null | undefined): Promise<string> {
  if (!agentId) return "";
  const { data, error } = await db.from("whatsapp_ai_agents").select("mensagem_finalizacao")
    .eq("user_id", userId).eq("id", agentId).maybeSingle<{ mensagem_finalizacao: string | null }>();
  return error ? "" : data?.mensagem_finalizacao?.trim() ?? "";
}

/** A equipe respondeu (celular ou painel): pausa a IA, sem mexer em pausa do painel nem em transferência. */
export async function pausarPelaEquipe(db: SupabaseClient, userId: string, conversaId: string) {
  const filtro = { user_id: userId, conversation_id: conversaId };
  const { data: atual } = await db.from(CONTROLES)
    .select("manual_takeover, redirecionado_em, redirecionado_motivo")
    .match(filtro).maybeSingle<ControleAtual>();
  const pausa = pausaPelaEquipe(atual);
  if (!pausa) return;
  const { error } = await db.from(CONTROLES).upsert({ ...filtro, ...pausa });
  if (!error) return;
  // Banco sem as colunas de transferência: ao menos a pausa precisa valer.
  const simples = await db.from(CONTROLES).upsert({ ...filtro, manual_takeover: true });
  if (simples.error) console.error("pausar pela equipe", simples.error.message);
}

/** Falha de leitura vale como ligado, para não calar a IA de quem usa o atendimento automático. */
async function atendeSozinha(db: SupabaseClient, agentId: string | null): Promise<boolean> {
  if (!agentId) return true;
  const { data, error } = await db.from("whatsapp_ai_agents").select("auto_atender")
    .eq("id", agentId).maybeSingle<{ auto_atender: boolean | null }>();
  return error ? true : data?.auto_atender !== false;
}

/**
 * A pausa da IA já venceu? Vale para equipe, botão, transferência e conclusão: 12h sem mensagens.
 * Assistente com início manual não volta sozinho. Na dúvida (falha de leitura), a pausa continua.
 */
export async function pausaVencida(db: SupabaseClient, input: { conversaId: string; agentId: string | null; pausadaEm: string | null | undefined; agora: number }): Promise<boolean> {
  const saida = await db.from("whatsapp_mensagens").select("criado_em")
    .eq("conversa_id", input.conversaId).eq("direcao", "saida")
    .order("criado_em", { ascending: false }).limit(1).maybeSingle<{ criado_em: string }>();
  if (saida.error) return false;
  const inicios = [saida.data?.criado_em, input.pausadaEm];
  const inicio = Math.max(0, ...inicios.map((v) => Date.parse(v ?? "") || 0));
  const entradas = await db.from("whatsapp_mensagens").select("criado_em")
    .eq("conversa_id", input.conversaId).eq("direcao", "entrada").gt("criado_em", new Date(inicio).toISOString())
    .order("criado_em", { ascending: true }).limit(500);
  if (entradas.error) return false;
  return silencioCumprido(inicios, (entradas.data as { criado_em: string }[]).map((m) => m.criado_em), input.agora)
    && await atendeSozinha(db, input.agentId);
}

/**
 * Atendimento finalizado (botão ou mensagem de finalização): fecha o fluxo, limpa o atendimento
 * anterior e devolve a conversa ao padrão do assistente.
 */
export async function devolverParaIa(db: SupabaseClient, input: {
  userId: string;
  conversaId: string;
  phoneNumberId: string;
  contatoWaId: string;
  agentId: string | null;
  token: string | null;
}) {
  if (input.token) {
    try {
      const { encerrarFluxoWhatsapp } = await import("./whatsapp-fluxos.server");
      await encerrarFluxoWhatsapp({
        userId: input.userId, conversaId: input.conversaId, phoneNumberId: input.phoneNumberId,
        contatoWaId: input.contatoWaId, token: input.token,
      });
    } catch (e) {
      console.error("encerrar fluxo", e instanceof Error ? e.message : e);
    }
  }
  const autoAtender = await atendeSozinha(db, input.agentId);
  // Novo ciclo começa do zero: sem transferência pendente e sem dados do atendimento anterior.
  const filtro = { user_id: input.userId, conversation_id: input.conversaId };
  const { error: ctrlErr } = await db.from(CONTROLES).upsert({
    ...filtro, manual_takeover: !autoAtender, atendente_membro_id: null, redirecionado_em: null, redirecionado_motivo: null,
  });
  if (ctrlErr) {
    const simples = await db.from(CONTROLES).upsert({ ...filtro, manual_takeover: !autoAtender });
    if (simples.error) console.error("devolver para a ia", simples.error.message);
  }
  // Próximo atendimento, próximos avisos à equipe.
  const avisos = await db.from(CONTROLES).update({ notificado_completo_em: null, notificado_transbordo_em: null }).match(filtro);
  if (avisos.error) console.error("limpar avisos", avisos.error.message);
  const dados = await db.from("whatsapp_conversas").update({ dados_capturados: {} }).eq("id", input.conversaId).eq("user_id", input.userId);
  if (dados.error) console.error("limpar dados capturados", dados.error.message);
  // O filtro Responder precisa distinguir encerramento de uma pausa manual da IA.
  const situacao = await db.from("whatsapp_conversas")
    .update({ status_atendimento: "encerrado", status_atendimento_em: new Date().toISOString() })
    .eq("id", input.conversaId).eq("user_id", input.userId);
  if (situacao.error && situacao.error.code !== "42703" && situacao.error.code !== "PGRST204") console.error("encerrar situacao", situacao.error.message);
}

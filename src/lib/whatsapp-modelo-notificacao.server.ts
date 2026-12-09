import { MODELO_LEMBRETE_CORPO, MODELO_LEMBRETE_IDIOMA, MODELO_LEMBRETE_NOME } from "./agenda-ia";
import { MODELO_NOTIFICACAO_CORPO, MODELO_NOTIFICACAO_IDIOMA, MODELO_NOTIFICACAO_NOME } from "./notificacoes-atendimento";

const GRAPH = "https://graph.facebook.com/v26.0";

export type StatusModelo = "APPROVED" | "PENDING" | "REJECTED" | "NAO_ENVIADO" | "ERRO";

async function consultar(token: string, wabaId: string): Promise<StatusModelo | null> {
  const r = await fetch(`${GRAPH}/${wabaId}/message_templates?name=${MODELO_NOTIFICACAO_NOME}&fields=name,status,language`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!r.ok) return "ERRO";
  const j = (await r.json().catch(() => ({}))) as { data?: { name: string; status: string; language: string }[] };
  const t = j.data?.find((x) => x.name === MODELO_NOTIFICACAO_NOME && x.language === MODELO_NOTIFICACAO_IDIOMA);
  if (!t) return null;
  return t.status === "APPROVED" ? "APPROVED" : t.status === "REJECTED" ? "REJECTED" : "PENDING";
}

/** Envia o modelo para a Meta se ainda não existir na conta comercial. Nunca lança erro. */
export async function garantirModeloNotificacao(token: string, wabaId: string): Promise<StatusModelo> {
  // O lembrete de reunião ao cliente é criado junto, sem afetar o resultado deste modelo.
  await garantirModeloLembrete(token, wabaId);
  // O convite de equipe também é um modelo padrão: cria ou corrige o rejeitado.
  try {
    const { modeloConvite } = await import("./equipe-convite.server");
    await modeloConvite(token, wabaId, true);
  } catch (e) {
    console.error("modelo convite", wabaId, e instanceof Error ? e.message : e);
  }
  try {
    const atual = await consultar(token, wabaId);
    if (atual) return atual;
    const r = await fetch(`${GRAPH}/${wabaId}/message_templates`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: MODELO_NOTIFICACAO_NOME,
        language: MODELO_NOTIFICACAO_IDIOMA,
        category: "UTILITY",
        components: [{
          type: "BODY",
          text: MODELO_NOTIFICACAO_CORPO,
          example: { body_text: [["Maria Souza", "+55 11 99999-9999", "Atendimento concluído pelo Assistente. Interesse: Plano mensal | Cidade: São Paulo"]] },
        }],
      }),
    });
    if (!r.ok) {
      console.error("modelo notificacao", wabaId, r.status, await r.text().catch(() => ""));
      return "ERRO";
    }
    const j = (await r.json().catch(() => ({}))) as { status?: string };
    return j.status === "APPROVED" ? "APPROVED" : "PENDING";
  } catch (e) {
    console.error("modelo notificacao", e instanceof Error ? e.message : e);
    return "ERRO";
  }
}

/** Cria na conta comercial o modelo de lembrete de reunião enviado ao cliente. Nunca lança erro. */
export async function garantirModeloLembrete(token: string, wabaId: string): Promise<void> {
  try {
    const r = await fetch(`${GRAPH}/${wabaId}/message_templates?name=${MODELO_LEMBRETE_NOME}&fields=name,language`, { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return;
    const j = (await r.json().catch(() => ({}))) as { data?: { name: string; language: string }[] };
    if (j.data?.some((x) => x.name === MODELO_LEMBRETE_NOME && x.language === MODELO_LEMBRETE_IDIOMA)) return;
    const c = await fetch(`${GRAPH}/${wabaId}/message_templates`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: MODELO_LEMBRETE_NOME,
        language: MODELO_LEMBRETE_IDIOMA,
        category: "UTILITY",
        components: [{ type: "BODY", text: MODELO_LEMBRETE_CORPO, example: { body_text: [["Maria Souza", "14/12", "15:00"]] } }],
      }),
    });
    if (!c.ok) console.error("modelo lembrete", wabaId, c.status, await c.text().catch(() => ""));
  } catch (e) {
    console.error("modelo lembrete", e instanceof Error ? e.message : e);
  }
}

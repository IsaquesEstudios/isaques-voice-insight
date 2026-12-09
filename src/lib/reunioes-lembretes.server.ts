import { chatDb } from "@/integrations/supabase/chat-db.server";
import { enviarLembreteEmail } from "./reunioes-lembrete-email.server";
import { MODELO_LEMBRETE_IDIOMA, MODELO_LEMBRETE_NOME, momentoLembrete, partesLembrete, telefoneParaWhatsapp } from "./agenda-ia";
import { linkNaDescricao } from "./reuniao-link";

const GRAPH = "https://graph.facebook.com/v26.0";
const MAX_TENTATIVAS = 3;

type Linha = { id: string; user_id: string; nome: string | null; telefone: string | null; email: string | null; agente: string | null; inicio: string; created_at: string; lembrete_tentativas: number | null };

/**
 * Envia ao cliente, pelo WhatsApp da própria conta e por e-mail, o lembrete das reuniões marcadas pela IA.
 * Basta um dos canais entregar para a reunião contar como lembrada; após 3 falhas a reunião deixa de ser tentada.
 */
export async function processarLembretesReuniao(agora = new Date()) {
  const { data, error } = await chatDb.from("reunioes_clientes").select("id, user_id, nome, telefone, email, agente, inicio, created_at, lembrete_tentativas")
    .is("lembrete_em", null).gt("inicio", new Date(agora.getTime() + 15 * 60_000).toISOString())
    .lt("inicio", new Date(agora.getTime() + 24 * 3600_000).toISOString()).lt("lembrete_tentativas", MAX_TENTATIVAS).limit(100);
  if (error) return { lembretesReuniao: 0 };
  let enviados = 0;
  for (const r of (data ?? []) as Linha[]) {
    const inicio = new Date(r.inicio);
    const quando = momentoLembrete(inicio, new Date(r.created_at));
    if (!quando || quando.getTime() > agora.getTime()) continue;
    const { data: evento } = await chatDb.from("agenda_eventos").select("descricao").eq("user_id", r.user_id)
      .eq("origem", "ia").eq("inicio", r.inicio).limit(1).maybeSingle<{ descricao: string | null }>();
    const link = linkNaDescricao(evento?.descricao);
    const whatsapp = await enviar(r, inicio, link).catch(() => false);
    const email = await enviarLembreteEmail({ ...r, link }, inicio);
    const ok = whatsapp || email;
    await chatDb.from("reunioes_clientes").update(ok ? { lembrete_em: new Date().toISOString() } : { lembrete_tentativas: (r.lembrete_tentativas ?? 0) + 1 })
      .eq("id", r.id).eq("user_id", r.user_id);
    if (ok) enviados++;
  }
  return { lembretesReuniao: enviados };
}

async function enviar(r: Linha, inicio: Date, link: string) {
  const to = r.telefone ? telefoneParaWhatsapp(r.telefone) : null;
  if (!to) return false;
  const { data: numero } = await chatDb.from("whatsapp_numeros").select("phone_number_id, waba_id").eq("user_id", r.user_id).limit(1)
    .maybeSingle<{ phone_number_id: string; waba_id: string }>();
  if (!numero) return false;
  const { data: conta } = await chatDb.from("whatsapp_accounts").select("access_token").eq("user_id", r.user_id).eq("waba_id", numero.waba_id)
    .maybeSingle<{ access_token: string | null }>();
  if (!conta?.access_token) return false;
  const [dia, hora] = partesLembrete(inicio);
  const nome = (r.nome ?? "").replace(/\s+/g, " ").trim() || "cliente";
  const res = await fetch(`${GRAPH}/${numero.phone_number_id}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${conta.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", to, type: "template",
      template: { name: MODELO_LEMBRETE_NOME, language: { code: MODELO_LEMBRETE_IDIOMA },
        components: [{ type: "body", parameters: [nome, dia, link ? `${hora} (link da reunião: ${link})` : hora].map((text) => ({ type: "text", text })) }] },
    }),
  });
  if (!res.ok) console.error("lembrete reuniao", res.status, await res.text().catch(() => ""));
  return res.ok;
}

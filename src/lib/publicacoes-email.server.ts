import { chatDb } from "@/integrations/supabase/chat-db.server";
import { sendTemplateEmail } from "./email-templates/send-email";
import { NOMES_REDE, type LinhaDestino } from "./publicacoes-regras";

/** Avisa o dono da conta que uma publicação não saiu. Nunca lança erro. */
export async function enviarFalhaPublicacao(d: Pick<LinhaDestino, "id" | "user_id" | "rede" | "agendado_para" | "erro" | "atualizado_em">, conta: string) {
  try {
    const { data } = await chatDb.auth.admin.getUserById(d.user_id);
    const email = data.user?.email;
    if (!email) return false;
    const quando = new Date(d.agendado_para).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
    const r = await sendTemplateEmail("publicacao-falhou", email, {
      templateData: { rede: NOMES_REDE[d.rede], quando, motivo: d.erro ?? "", ...(conta ? { conta } : {}) },
      idempotencyKey: `publicacao-falhou-${d.id}-${Date.parse(d.atualizado_em)}`,
    });
    return r.sent;
  } catch (e) {
    console.error("aviso publicacao", e instanceof Error ? e.message : "falha");
    return false;
  }
}

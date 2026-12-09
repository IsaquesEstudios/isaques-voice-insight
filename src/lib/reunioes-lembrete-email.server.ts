import { z } from "zod";
import { partesLembrete } from "./agenda-ia";
import { sendTemplateEmail } from "./email-templates/send-email";
import { normalizarLinkReuniao } from "./reuniao-link";

type Reuniao = { id: string; nome: string | null; email: string | null; agente: string | null; link?: string };

/**
 * Lembrete da reunião por e-mail, para o endereço guardado com a reunião. Nunca lança erro:
 * devolve se o e-mail foi aceito para envio. A chave por reunião evita lembrete repetido.
 */
export async function enviarLembreteEmail(r: Reuniao, inicio: Date): Promise<boolean> {
  const email = z.string().trim().email().safeParse(r.email ?? "");
  if (!email.success) return false;
  const [dia, hora] = partesLembrete(inicio);
  const nome = (r.nome ?? "").replace(/\s+/g, " ").trim();
  const agente = (r.agente ?? "").replace(/\s+/g, " ").trim();
  const link = normalizarLinkReuniao(r.link);
  try {
    const res = await sendTemplateEmail("lembrete-reuniao", email.data, {
      templateData: { dia, hora, ...(nome ? { nome } : {}), ...(agente ? { agente } : {}), ...(link ? { link } : {}) },
      idempotencyKey: `lembrete-reuniao-${r.id}`,
    });
    return res.sent;
  } catch (e) {
    console.error("lembrete reuniao email", e instanceof Error ? e.message : "falha");
    return false;
  }
}

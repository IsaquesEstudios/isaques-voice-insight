// Backup semanal das mensagens do WhatsApp: planilha CSV compactada, guardada por 12 semanas.
import { chatDb } from "@/integrations/supabase/chat-db.server";
import { semanaPassada } from "./semana";

type Mensagem = { id: string; conversa_id: string; criado_em: string; direcao: string; tipo: string; texto: string | null; media_nome: string | null };
type Conversa = { id: string; contato_nome: string | null; contato_wa_id: string };

/** Célula segura: aspas escapadas e texto que começa como fórmula não é executado pelo Excel. */
export function celula(valor: string) {
  const v = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
  return `"${v.replace(/"/g, '""')}"`;
}

export function montarPlanilha(mensagens: Mensagem[], conversas: Map<string, Conversa>) {
  const linhas = mensagens.map((m) => {
    const c = conversas.get(m.conversa_id);
    return [
      new Date(m.criado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }),
      c?.contato_nome ?? "", c?.contato_wa_id ?? "",
      m.direcao === "entrada" ? "Recebida" : "Enviada", m.tipo, m.texto ?? m.media_nome ?? "",
    ].map(celula).join(";");
  });
  return `\uFEFF${["Data", "Contato", "Telefone", "Direção", "Tipo", "Mensagem"].map(celula).join(";")}\r\n${linhas.join("\r\n")}\r\n`;
}

async function compactar(texto: string) {
  const fluxo = new Blob([texto]).stream().pipeThrough(new CompressionStream("gzip"));
  return Buffer.from(await new Response(fluxo).arrayBuffer()).toString("base64");
}

/** O banco devolve no máximo 1.000 linhas por leitura: percorre a semana em páginas. */
async function lerSemana(userId: string, inicio: string, fim: string) {
  const mensagens: Mensagem[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await chatDb.from("whatsapp_mensagens").select("id, conversa_id, criado_em, direcao, tipo, texto, media_nome")
      .eq("user_id", userId).gte("criado_em", inicio).lt("criado_em", fim)
      .order("criado_em", { ascending: true }).order("id", { ascending: true }).range(de, de + 999);
    if (error) throw new Error(error.message);
    mensagens.push(...((data ?? []) as Mensagem[]));
    if ((data ?? []).length < 1000) break;
  }
  const ids = [...new Set(mensagens.map((m) => m.conversa_id))];
  const conversas = new Map<string, Conversa>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await chatDb.from("whatsapp_conversas").select("id, contato_nome, contato_wa_id").eq("user_id", userId).in("id", ids.slice(i, i + 100));
    if (error) throw new Error(error.message);
    for (const c of (data ?? []) as Conversa[]) conversas.set(c.id, c);
  }
  return { mensagens, conversas };
}

/** Gera os backups que faltam da última semana fechada, poucas contas por rodada. */
export async function gerarBackupsSemanais(agora = new Date(), limite = 2) {
  const { semana, inicio, fim } = semanaPassada(agora);
  let gerados = 0;
  for (let i = 0; i < limite; i++) {
    const { data: userId, error } = await chatDb.rpc("backup_reservar", { p_semana: semana, p_inicio: inicio, p_fim: fim });
    if (error || !userId) break;
    const gravar = (dados: Record<string, unknown>) => chatDb.from("whatsapp_backups")
      .update({ ...dados, atualizado_em: new Date().toISOString() } as never).eq("user_id", userId).eq("semana", semana);
    try {
      const { mensagens, conversas } = await lerSemana(userId, inicio, fim);
      const conteudo = await compactar(montarPlanilha(mensagens, conversas));
      const r = await gravar({ status: "pronto", mensagens: mensagens.length, bytes: Math.ceil(conteudo.length * 0.75), conteudo });
      if (r.error) throw new Error(r.error.message);
      gerados++;
    } catch (e) {
      console.error("backup semanal", e instanceof Error ? e.message : "falha");
      await gravar({ status: "falhou" });
    }
  }
  return gerados;
}

export type BackupSemanal = { id: string; semana: string; mensagens: number; bytes: number };

export async function listarBackups(userId: string): Promise<BackupSemanal[]> {
  const { data, error } = await chatDb.from("whatsapp_backups").select("id, semana, mensagens, bytes")
    .eq("user_id", userId).eq("status", "pronto").order("semana", { ascending: false }).limit(12);
  if (error) throw new Error("Não foi possível carregar os backups.");
  return (data ?? []) as BackupSemanal[];
}

export async function lerBackup(userId: string, id: string) {
  const { data, error } = await chatDb.from("whatsapp_backups").select("semana, conteudo")
    .eq("user_id", userId).eq("id", id).eq("status", "pronto").maybeSingle<{ semana: string; conteudo: string }>();
  if (error || !data) throw new Error("Backup não encontrado.");
  return data;
}

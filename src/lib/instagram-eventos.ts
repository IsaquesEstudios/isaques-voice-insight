// Converte os vários formatos do Direct (texto, story, mídia, compartilhamento, botões, anúncios) num texto único.
export type AnexoDirect = { type?: string; payload?: { url?: string; title?: string } | null };
export type MensagemEventoDirect = {
  mid: string; text?: string; is_echo?: boolean; app_id?: string | number; is_deleted?: boolean; is_unsupported?: boolean;
  attachments?: AnexoDirect[]; reply_to?: { mid?: string; story?: { url?: string; id?: string } };
  quick_reply?: { payload?: string }; referral?: { source?: string; type?: string; ref?: string };
};
export type EventoDirect = {
  sender?: { id: string }; recipient?: { id: string }; timestamp?: number;
  message?: MensagemEventoDirect; postback?: { mid?: string; title?: string; payload?: string };
};

const ROTULOS: Record<string, string> = {
  image: "[Enviou uma imagem]", video: "[Enviou um vídeo]", audio: "[Enviou um áudio]", file: "[Enviou um arquivo]",
  share: "[Compartilhou uma publicação]", ig_post: "[Compartilhou uma publicação]", ig_reel: "[Compartilhou um reel]", reel: "[Compartilhou um reel]",
  story_mention: "[Mencionou você em um story]", ephemeral: "[Enviou uma mídia temporária]", unsupported_type: "[Enviou um conteúdo não suportado]",
};

/** Texto que representa a interação, ou null quando ela não é uma mensagem do cliente (reação, leitura, apagada). */
export function descreverEventoDirect(e: EventoDirect): { mid: string; texto: string } | null {
  if (e.postback?.mid) {
    const t = (e.postback.title || e.postback.payload || "").trim();
    return t ? { mid: e.postback.mid, texto: t } : null;
  }
  const m = e.message;
  if (!m?.mid || m.is_deleted) return null;
  const partes: string[] = [];
  if (m.reply_to?.story) partes.push("[Respondeu ao seu story]");
  if (m.referral) partes.push("[Veio de um anúncio]");
  for (const a of m.attachments ?? []) partes.push(ROTULOS[a.type ?? ""] ?? "[Enviou um anexo]");
  if (m.is_unsupported && !m.attachments?.length) partes.push(ROTULOS.unsupported_type);
  const texto = m.text?.trim() || (m.quick_reply?.payload ?? "").trim();
  if (texto) partes.push(texto);
  return partes.length ? { mid: m.mid, texto: [...new Set(partes)].join("\n") } : null;
}

export function entradaAutomatizavel(evento: EventoDirect, agora = Date.now()) {
  return Boolean(descreverEventoDirect(evento) && !evento.message?.is_echo && evento.sender?.id && evento.timestamp &&
    evento.timestamp <= agora && agora - evento.timestamp < 24 * 60 * 60 * 1000);
}

export type MensagemGraphDirect = {
  message?: string; attachments?: { data?: { image_data?: unknown; video_data?: unknown; file_url?: string; mime_type?: string }[] };
  shares?: { data?: unknown[] }; story?: { mention?: unknown; reply_to?: unknown };
};

/** Mesmo tratamento para mensagens lidas da Graph API (lista do Direct e histórico da IA). */
export function descreverMensagemGraph(m: MensagemGraphDirect): string {
  const partes: string[] = [];
  if (m.story?.reply_to) partes.push("[Respondeu ao seu story]");
  if (m.story?.mention) partes.push(ROTULOS.story_mention);
  for (const a of m.attachments?.data ?? []) {
    partes.push(a.image_data ? ROTULOS.image : a.video_data ? ROTULOS.video : a.mime_type?.startsWith("audio") ? ROTULOS.audio : ROTULOS.file);
  }
  if (m.shares?.data?.length) partes.push(ROTULOS.share);
  if (m.message?.trim()) partes.push(m.message.trim());
  return partes.join("\n");
}

export const CAMPOS_MENSAGEM_COMPLETOS = "id,message,created_time,from{id,username},attachments,shares,story";
export const CAMPOS_MENSAGEM_BASICOS = "id,message,created_time,from{id,username}";

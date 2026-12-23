// Conversão da conversa montada para o Gemini no formato aceito pelo ChatGPT (IA reserva).
export type ParteGemini = { text?: string; inline_data?: { mime_type: string; data: string } };
export type ConteudoGemini = { role: string; parts: Record<string, unknown>[] };

type ParteOpenAi = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
export type MensagemOpenAi =
  | { role: "system" | "assistant"; content: string }
  | { role: "user"; content: ParteOpenAi[] };

export const AUDIO_NAO_OUVIDO =
  "[O cliente enviou um áudio que não pôde ser ouvido. Peça, com gentileza, que ele escreva a mensagem.]";

export const ARQUIVO_NAO_LIDO =
  "[O arquivo enviado pelo cliente não pôde ser aberto. Não invente o conteúdo: peça, com gentileza, que ele escreva a informação.]";

/** Identifica cada áudio pela posição, para casar com a transcrição feita à parte. */
export const chaveAudio = (mensagem: number, parte: number) => `${mensagem}:${parte}`;

export function audiosDaConversa(contents: ConteudoGemini[]) {
  const audios: { chave: string; mimeType: string; data: string }[] = [];
  contents.forEach((conteudo, i) =>
    (conteudo.parts as ParteGemini[]).forEach((parte, j) => {
      if (parte.inline_data?.mime_type.startsWith("audio/"))
        audios.push({ chave: chaveAudio(i, j), mimeType: parte.inline_data.mime_type, data: parte.inline_data.data });
    }),
  );
  return audios;
}

/** Mesma instrução e mesmo histórico do Gemini; áudios entram como texto transcrito. */
export function paraMensagensOpenAi(
  instrucao: string,
  contents: ConteudoGemini[],
  transcricoes: Record<string, string> = {},
): MensagemOpenAi[] {
  const mensagens: MensagemOpenAi[] = [{ role: "system", content: instrucao }];
  contents.forEach((conteudo, i) => {
    const partes: ParteOpenAi[] = [];
    (conteudo.parts as ParteGemini[]).forEach((parte, j) => {
      if (parte.inline_data) {
        const { mime_type: mime, data } = parte.inline_data;
        if (mime.startsWith("image/")) partes.push({ type: "image_url", image_url: { url: `data:${mime};base64,${data}` } });
        else if (!mime.startsWith("audio/")) partes.push({ type: "text", text: ARQUIVO_NAO_LIDO });
        else {
          const transcricao = transcricoes[chaveAudio(i, j)]?.trim();
          partes.push({ type: "text", text: transcricao ? `Transcrição do áudio do cliente: ${transcricao}` : AUDIO_NAO_OUVIDO });
        }
      } else if (parte.text?.trim()) partes.push({ type: "text", text: parte.text });
    });
    if (!partes.length) return;
    if (conteudo.role === "user") mensagens.push({ role: "user", content: partes });
    else mensagens.push({ role: "assistant", content: partes.map((p) => (p.type === "text" ? p.text : "")).join("\n").trim() });
  });
  return mensagens;
}

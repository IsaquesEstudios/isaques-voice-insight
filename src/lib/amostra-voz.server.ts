// Amostra da voz do agente, gravada na hora com a chave do Gemini da conta.
import type { VozDoAgente } from "./ligacao-ia";
import { vozDoAtendente } from "./vozes-atendente";

const MODELO = "gemini-3.8-flash-tts";
const TAXA = 24_000;
// Os mesmos pedidos de estilo do atendente de voz: a amostra precisa soar como a ligação.
const RITMOS = { devagar: " Fale devagar.", normal: "", rapida: " Fale um pouco mais rápido." } as const;
const ESTILOS = { acolhedor: " Jeito acolhedor e paciente.", formal: " Jeito formal e respeitoso.", animado: " Jeito animado e leve.", direto: " Jeito direto e objetivo." } as const;

/** O Gemini devolve o som puro; o navegador precisa do cabeçalho de WAV. */
function comoWav(pcm: Buffer) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(TAXA, 24); h.writeUInt32LE(TAXA * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

export async function gerarAmostra(apiKey: string, voz: VozDoAgente, nome: string): Promise<string> {
  const texto = `Oi! ${nome ? `Aqui é ${nome}, assistente virtual.` : "Sou a sua assistente virtual."} Estou ligando para confirmar o seu horário. Posso falar com você agora?`;
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: texto, speechMetadata: { style: `Português brasileiro natural, como numa conversa ao telefone.${RITMOS[voz.velocidade]}${ESTILOS[voz.jeito]}` } }] }],
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: vozDoAtendente(voz.voz_id).nome } } } },
    }),
    signal: AbortSignal.timeout(25_000),
  });
  if (res.status === 429) throw new Error("O limite de áudios da sua chave do Gemini foi atingido por agora. Tente mais tarde.");
  if (res.status === 401 || res.status === 403) throw new Error("O Google recusou a chave do Gemini. Confira em Outros → Integrações.");
  const corpo = (await res.json().catch(() => null)) as { candidates?: { content?: { parts?: { inlineData?: { data?: string } }[] } }[] } | null;
  const som = Buffer.concat((corpo?.candidates?.[0]?.content?.parts ?? []).flatMap((p) => (p.inlineData?.data ? [Buffer.from(p.inlineData.data, "base64")] : [])));
  if (!res.ok || !som.length) {
    console.error("amostra de voz", res.status);
    throw new Error("Não foi possível gravar a amostra. Tente novamente.");
  }
  return `data:audio/wav;base64,${comoWav(som).toString("base64")}`;
}

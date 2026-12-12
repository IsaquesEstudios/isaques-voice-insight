// IA reserva (ChatGPT): responde no lugar do Gemini quando ele falha.
import type { SupabaseClient } from "@supabase/supabase-js";
import { audiosDaConversa, paraMensagensOpenAi, type ConteudoGemini } from "./openai-reserva";

import { normalizarTemperatura } from "./assistente-config";

const API = "https://api.openai.com/v1";
// Do mais novo ao mais antigo: segue para o próximo quando a conta não tem acesso ao modelo.
const MODELOS = ["gpt-5-mini", "gpt-4.1-mini", "gpt-4o-mini"];
const MODELOS_TRANSCRICAO = ["gpt-4o-mini-transcribe", "whisper-1"];
const EXTENSOES: Record<string, string> = { "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/aac": "m4a", "audio/wav": "wav", "audio/webm": "webm", "audio/amr": "amr" };

/** Chave reserva do dono da conta; coluna ausente, sem chave ou erro contam como "sem reserva". */
export async function chaveReservaOpenAi(db: SupabaseClient, userId: string): Promise<string | null> {
  try {
    const { data, error } = await db.from("whatsapp_ai_credentials").select("openai_api_key_ciphertext").eq("user_id", userId).maybeSingle();
    const cifrada = (data as { openai_api_key_ciphertext?: string | null } | null)?.openai_api_key_ciphertext;
    if (error || !cifrada) return null;
    const { decryptApiKey } = await import("./whatsapp-ai.server");
    return await decryptApiKey(cifrada);
  } catch {
    return null;
  }
}

async function transcrever(apiKey: string, audio: { mimeType: string; data: string }) {
  const mime = (audio.mimeType.split(";")[0] ?? "audio/ogg").trim();
  for (const modelo of MODELOS_TRANSCRICAO) {
    const form = new FormData();
    form.append("file", new Blob([Buffer.from(audio.data, "base64")], { type: mime }), `audio.${EXTENSOES[mime] ?? "ogg"}`);
    form.append("model", modelo);
    const res = await fetch(`${API}/audio/transcriptions`, { method: "POST", headers: { Authorization: `Bearer ${apiKey}` }, body: form });
    if (!res.ok) continue;
    const body = (await res.json().catch(() => ({}))) as { text?: string };
    if (body.text?.trim()) return body.text.trim();
  }
  return "";
}

export async function gerarRespostaOpenAi(input: {
  apiKey: string;
  instrucao: string;
  contents: ConteudoGemini[];
  temperatura?: number;
  onUsage?: (u: { prompt: number; output: number; cached: number; total: number }) => void;
}) {
  const transcricoes: Record<string, string> = {};
  for (const audio of audiosDaConversa(input.contents)) transcricoes[audio.chave] = await transcrever(input.apiKey, audio).catch(() => "");
  const messages = paraMensagensOpenAi(input.instrucao, input.contents, transcricoes);
  let erro = "O ChatGPT recusou a solicitação.";
  for (const model of MODELOS) {
    const res = await fetch(`${API}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${input.apiKey}` },
      body: JSON.stringify({ model, messages, max_completion_tokens: 8_192, ...(model.startsWith("gpt-5") ? {} : { temperature: normalizarTemperatura(input.temperatura) }) }),
    });
    const body = (await res.json().catch(() => ({}))) as {
      choices?: { message?: { content?: string | null } }[];
      error?: { message?: string };
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
    };
    if (!res.ok) {
      erro = body.error?.message ?? erro;
      // Modelo indisponível para esta conta: tenta o seguinte. Outros erros não mudam com o modelo.
      if (res.status === 400 || res.status === 404) continue;
      break;
    }
    const texto = body.choices?.[0]?.message?.content?.trim();
    if (!texto) { erro = "O ChatGPT não retornou uma resposta."; continue; }
    if (body.usage && input.onUsage)
      input.onUsage({ prompt: body.usage.prompt_tokens ?? 0, output: body.usage.completion_tokens ?? 0, cached: body.usage.prompt_tokens_details?.cached_tokens ?? 0, total: body.usage.total_tokens ?? 0 });
    return texto;
  }
  throw new Error(erro);
}

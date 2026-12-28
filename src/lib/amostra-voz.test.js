import { afterEach, expect, test } from "bun:test";
import { gerarAmostra } from "./amostra-voz.server";

const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });
const VOZ = { voz_id: "google/gemini-live-1:Kore", velocidade: "devagar", jeito: "formal" };
const responder = (corpo, status = 200) => { const pedidos = []; globalThis.fetch = async (url, o) => { pedidos.push({ url: String(url), chave: o.headers["x-goog-api-key"], corpo: JSON.parse(o.body) }); return Response.json(corpo, { status }); }; return pedidos; };

test("grava a frase com a voz, o ritmo e o jeito, e devolve um WAV que toca", async () => {
  const pcm = Buffer.from([1, 0, 2, 0, 3, 0]);
  const pedidos = responder({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data: pcm.toString("base64") } }] } }] });
  const url = await gerarAmostra("minha-chave", VOZ, "Luna");
  const [p] = pedidos, parte = p.corpo.contents[0].parts[0];
  expect([p.chave, p.url.includes("minha-chave"), p.corpo.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName]).toEqual(["minha-chave", false, "Kore"]);
  expect(parte.text).toContain("Luna");
  expect(parte.speechMetadata.style).toMatch(/devagar.*formal/i);
  const wav = Buffer.from(url.replace("data:audio/wav;base64,", ""), "base64");
  expect([wav.toString("latin1", 0, 4), wav.readUInt32LE(24), wav.readUInt32LE(40), wav.subarray(44).equals(pcm)]).toEqual(["RIFF", 24000, 6, true]);
});
test("a amostra fala no idioma do agente", async () => {
  const pedidos = responder({ candidates: [{ content: { parts: [{ inlineData: { data: "AQAC" } }] } }] });
  await gerarAmostra("k", VOZ, "Luna", "es");
  const parte = pedidos[0].corpo.contents[0].parts[0];
  expect([parte.text.includes("Soy Luna"), /espanhol/i.test(parte.speechMetadata.style), /portugu/i.test(parte.speechMetadata.style)]).toEqual([true, true, false]);
});
test("limite, chave recusada e resposta vazia viram avisos claros", async () => {
  responder({}, 429); await expect(gerarAmostra("k", VOZ, "")).rejects.toThrow(/limite/i);
  responder({}, 403); await expect(gerarAmostra("k", VOZ, "")).rejects.toThrow(/chave/i);
  responder({ candidates: [] }); await expect(gerarAmostra("k", VOZ, "")).rejects.toThrow(/novamente/i);
});

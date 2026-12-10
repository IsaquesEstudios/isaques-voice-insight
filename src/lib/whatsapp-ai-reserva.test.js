import { afterEach, expect, test } from "bun:test";
import { generateGeminiReply } from "./whatsapp-ai.server";

const fetchOriginal = globalThis.fetch;
afterEach(() => { globalThis.fetch = fetchOriginal; });

const agente = { name: "Ana", area: "Vendas", mission: "Atender", tone: "cordial", emoji_usage: "nenhum", response_length: "curta", restrictions: "", knowledge: "Preço: R$ 100" };
const historico = [{ direcao: "entrada", texto: "Quanto custa?" }];
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function simular({ gemini }) {
  const chamadas = [];
  globalThis.fetch = async (url, init) => {
    const alvo = String(url);
    chamadas.push({ alvo, corpo: typeof init?.body === "string" ? JSON.parse(init.body) : null });
    if (alvo.includes("generativelanguage")) return gemini();
    if (alvo.includes("/chat/completions")) {
      const corpo = JSON.parse(init.body);
      if (corpo.model === "gpt-5-mini") return json(404, { error: { message: "model not found" } });
      return json(200, { choices: [{ message: { content: "Custa R$ 100." } }] });
    }
    return json(500, {});
  };
  return chamadas;
}

test("com o Gemini fora do ar, o ChatGPT responde com o mesmo prompt e histórico", async () => {
  const chamadas = simular({ gemini: () => json(400, { error: { message: "API key not valid" } }) });
  const resposta = await generateGeminiReply({ apiKey: "g", reservaApiKey: "o", agent: agente, history: historico });
  expect(resposta).toBe("Custa R$ 100.");
  const gemini = chamadas.find((c) => c.alvo.includes(":generateContent"));
  const openai = chamadas.filter((c) => c.alvo.includes("/chat/completions")).at(-1);
  expect(openai.corpo.messages[0]).toEqual({ role: "system", content: gemini.corpo.system_instruction.parts[0].text });
  expect(openai.corpo.messages[1].content.map((p) => p.text)).toEqual(gemini.corpo.contents[0].parts.map((p) => p.text));
});

test("sem chave reserva, a falha do Gemini continua sendo reportada", async () => {
  simular({ gemini: () => json(400, { error: { message: "API key not valid" } }) });
  await expect(generateGeminiReply({ apiKey: "g", agent: agente, history: historico })).rejects.toThrow("API key not valid");
});

test("com o Gemini respondendo, o ChatGPT não é chamado", async () => {
  const chamadas = simular({ gemini: () => json(200, { name: "cachedContents/x", candidates: [{ content: { parts: [{ text: "Custa R$ 100, tudo certo." }] } }] }) });
  const resposta = await generateGeminiReply({ apiKey: "g2", reservaApiKey: "o", agent: agente, history: historico });
  expect(resposta).toBe("Custa R$ 100, tudo certo.");
  expect(chamadas.some((c) => c.alvo.includes("openai.com"))).toBe(false);
});

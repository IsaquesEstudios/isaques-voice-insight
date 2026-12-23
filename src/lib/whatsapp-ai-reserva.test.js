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

test("Gemini recebe o prompt inteiro com todos os assuntos e temperatura 0,2", async () => {
  const chamadas = simular({ gemini: () => json(200, { candidates: [{ content: { parts: [{ text: "Custa R$ 100." }] } }] }) });
  await generateGeminiReply({ apiKey: "temperatura-baixa", agent: { ...agente, temperatura: 0.2, quando_redirecionar: "Transfira ao pedir desconto.", assuntos: [
    { nome: "Vendas", gatilhos: "preço", instrucoes: "Venda por R$ 100." },
    { nome: "Suporte", gatilhos: "erro", instrucoes: "Peça o código do erro." },
  ] }, history: historico });
  const chamada = chamadas.find((c) => c.alvo.includes(":generateContent"));
  expect(chamada.corpo.generationConfig.temperature).toBe(0.2);
  const prompt = chamada.corpo.system_instruction.parts[0].text;
  expect(prompt).toContain("Venda por R$ 100.");
  expect(prompt).toContain("Peça o código do erro.");
  expect(prompt).toContain("Transfira ao pedir desconto.");
  expect(prompt).not.toContain("ASSUNTO ATUAL DA CONVERSA");
});

test("ChatGPT compatível recebe temperatura 0,9 sem quebrar GPT-5", async () => {
  const chamadas = simular({ gemini: () => json(400, { error: { message: "API key not valid" } }) });
  await generateGeminiReply({ apiKey: "temperatura-reserva", reservaApiKey: "o", agent: { ...agente, temperatura: 0.9 }, history: historico });
  const openai = chamadas.filter((c) => c.alvo.includes("/chat/completions"));
  expect(openai[0].corpo.model).toBe("gpt-5-mini");
  expect(openai[0].corpo).not.toHaveProperty("temperature");
  expect(openai.at(-1).corpo.temperature).toBe(0.9);
});

test("instrução longa vai direto na resposta, sem criar cache pago no Google", async () => {
  const chamadas = simular({ gemini: () => json(200, { name: "cachedContents/x", candidates: [{ content: { parts: [{ text: "ok" }] } }] }) });
  await generateGeminiReply({ apiKey: "longa", agent: { ...agente, knowledge: "x".repeat(20_000) }, history: historico });
  expect(chamadas).toHaveLength(1);
  expect(chamadas[0].corpo.system_instruction.parts[0].text).toContain("x".repeat(20_000));
});

test("PDF na IA reserva vira aviso de arquivo não aberto, não de áudio", async () => {
  const chamadas = simular({ gemini: () => json(400, { error: { message: "API key not valid" } }) });
  await generateGeminiReply({ apiKey: "g", reservaApiKey: "o", agent: agente, history: [{ direcao: "entrada", texto: "📎 a.pdf", tipo: "document", media: { kind: "pdf", mimeType: "application/pdf", data: "eA==" } }] });
  const textos = JSON.stringify(chamadas.at(-1).corpo.messages);
  expect(textos).toContain("não pôde ser aberto");
  expect(textos).not.toContain("áudio que não pôde");
});

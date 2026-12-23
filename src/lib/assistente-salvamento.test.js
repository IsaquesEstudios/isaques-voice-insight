import { beforeEach, expect, mock, test } from "bun:test";

mock.module("@tanstack/react-start", () => ({ createServerFn: () => {
  let validar = (data) => data;
  const chain = { middleware: () => chain, inputValidator: (fn) => { validar = fn; return chain; },
    handler: (fn) => (args = {}) => fn({ data: validar(args.data), context: { userId: "owner-test" } }) };
  return chain;
} }));
mock.module("@/integrations/supabase/external-auth-middleware", () => ({ requireSupabaseAuth: {} }));
mock.module("@/lib/acesso-middleware", () => ({ requireAcesso: {} }));
mock.module("@/lib/permissao-middleware", () => ({ exigirPagina: () => ({}), exigirPaginaSemAssinatura: () => ({}), requirePublicacoes: {} }));

let linha;
let semTemperatura;
let semFinalizacao;
let falhaGravacao;
let gravacoes;
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb: { from: () => {
  let campos = "", alteracoes = null;
  const filtros = {};
  const query = { select: (s) => { campos = s; return query; }, eq: (c, v) => { filtros[c] = v; return query; },
    order: () => query, limit: () => query,
    update: (valor) => { alteracoes = valor; return query; },
    then: (resolve, reject) => Promise.resolve().then(() => {
      expect(filtros.user_id).toBe("owner-test");
      if (campos.includes("temperatura") && semTemperatura) return { data: null, error: { message: "column temperatura does not exist" } };
      if (campos.includes("mensagem_finalizacao") && semFinalizacao) return { data: null, error: { message: "column mensagem_finalizacao does not exist" } };
      if (alteracoes) {
        expect(filtros.id).toBe(linha.id);
        if (falhaGravacao) return { data: null, error: { message: "save failed" } };
        gravacoes += 1;
        linha = { ...linha, ...alteracoes };
      }
      return { data: [linha], error: null };
    }).then(resolve, reject),
  };
  return query;
} } }));

const { saveWhatsappAiAgent, listWhatsappAiAgents } = await import("./whatsapp-ai.functions");
const entrada = { id: "00000000-0000-4000-8000-000000000001", name: "Ana", area: "Vendas", tone: "acolhedor", emojiUsage: "raramente", responseLength: "medias", knowledge: "Atenda com atenção.", temperatura: 0.2,
  quandoRedirecionar: "Ao pedir desconto, transfira.", assuntos: [{ nome: "Vendas", gatilhos: "preço", instrucoes: "O preço é R$ 250." }] };

beforeEach(() => {
  linha = { id: entrada.id, user_id: "owner-test", knowledge: "Prompt antigo", assuntos: entrada.assuntos, quando_redirecionar: entrada.quandoRedirecionar };
  semTemperatura = false; semFinalizacao = false; falhaGravacao = false; gravacoes = 0;
});

test("salva prompt reunido e temperatura 0,2 juntos e lê novamente sem assuntos separados", async () => {
  await saveWhatsappAiAgent({ data: entrada });
  expect(gravacoes).toBe(1);
  expect(linha.assuntos).toEqual([]);
  expect(linha.quando_redirecionar).toBe("");
  const [salvo] = await listWhatsappAiAgents();
  expect(salvo.knowledge).toContain("O preço é R$ 250.");
  expect(salvo.knowledge).toContain("Ao pedir desconto, transfira.");
  expect(salvo.temperatura).toBe(0.2);
});

test("falha de gravação preserva os assuntos e a condição de transferência antigos", async () => {
  falhaGravacao = true;
  await expect(saveWhatsappAiAgent({ data: entrada })).rejects.toThrow("save failed");
  expect(gravacoes).toBe(0);
  expect(linha.knowledge).toBe("Prompt antigo");
  expect(linha.assuntos).toEqual(entrada.assuntos);
  expect(linha.quando_redirecionar).toBe(entrada.quandoRedirecionar);
});

test("sem coluna de temperatura não finge salvar um valor personalizado", async () => {
  semTemperatura = true;
  await expect(saveWhatsappAiAgent({ data: entrada })).rejects.toThrow("ainda precisa ser ativado");
  expect(gravacoes).toBe(0);
});

test("sem coluna de temperatura permite manter o padrão 0,7 e salvar o prompt", async () => {
  semTemperatura = true;
  await saveWhatsappAiAgent({ data: { ...entrada, temperatura: 0.7 } });
  expect(gravacoes).toBe(1);
  expect(linha).not.toHaveProperty("temperatura");
  const [salvo] = await listWhatsappAiAgents();
  expect(salvo.temperatura).toBe(0.7);
});

test("rejeita temperaturas fora de zero a um antes de gravar", () => {
  expect(() => saveWhatsappAiAgent({ data: { ...entrada, temperatura: -0.1 } })).toThrow();
  expect(() => saveWhatsappAiAgent({ data: { ...entrada, temperatura: 1.1 } })).toThrow();
  expect(gravacoes).toBe(0);
});

test("mensagem de finalização é salva, lida e preservada quando não informada", async () => {
  await saveWhatsappAiAgent({ data: { ...entrada, mensagemFinalizacao: "Atendimento finalizado, obrigado!" } });
  await saveWhatsappAiAgent({ data: entrada });
  const [salvo] = await listWhatsappAiAgents();
  expect(salvo.mensagem_finalizacao).toBe("Atendimento finalizado, obrigado!");
});

test("mensagem de finalização curta demais é recusada", () => {
  expect(() => saveWhatsappAiAgent({ data: { ...entrada, mensagemFinalizacao: "Obrigado" } })).toThrow();
  expect(gravacoes).toBe(0);
});

test("sem a coluna da mensagem de finalização, avisa em vez de fingir que salvou", async () => {
  semFinalizacao = true;
  await expect(saveWhatsappAiAgent({ data: { ...entrada, mensagemFinalizacao: "Atendimento finalizado, obrigado!" } })).rejects.toThrow("ainda precisa ser ativada");
  expect(gravacoes).toBe(0);
  await saveWhatsappAiAgent({ data: { ...entrada, mensagemFinalizacao: "" } });
  expect(gravacoes).toBe(1);
  expect(linha).not.toHaveProperty("mensagem_finalizacao");
});

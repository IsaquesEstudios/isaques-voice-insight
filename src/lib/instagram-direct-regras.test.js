import { expect, test } from "bun:test";
import { atendenteEncerramento, cachePerfilValido, calcularMetricasContato, correspondeDirect, mensagemEncerramento, pausaDirectAtiva } from "./instagram-direct-regras";

test("busca respeita o filtro exclusivo: IA automática versus atendimento pendente", () => {
  expect(correspondeDirect("ia", true, false, "joao", "João Silva")).toBe(true);
  expect(correspondeDirect("ia", true, true, "joao", "João Silva")).toBe(false);
  expect(correspondeDirect("pendente", true, false, "joao", "João Silva")).toBe(false);
  expect(correspondeDirect("pendente", true, true, "joao", "João Silva")).toBe(true);
  expect(correspondeDirect("todos", false, false, "maria", "João Silva")).toBe(false);
});
test("Responder no Direct exclui finalizadas e mantém busca nas conversas abertas sem IA", () => {
  expect(correspondeDirect("pendente", true, true, "joao", "João Silva", true)).toBe(false);
  expect(correspondeDirect("pendente", false, false, "joao", "João Silva", true)).toBe(false);
  expect(correspondeDirect("pendente", true, true, "joao", "João Silva", false)).toBe(true);
  expect(correspondeDirect("pendente", true, true, "maria", "João Silva", false)).toBe(false);
  expect(correspondeDirect("todos", false, true, "joao", "João Silva", true)).toBe(true);
});
test("cache expira exatamente em 24 horas", () => {
  const t = Date.parse("2026-11-29T12:00:00Z");
  expect(cachePerfilValido("2026-11-28T12:00:01Z", t)).toBe(true);
  expect(cachePerfilValido("2026-11-28T12:00:00Z", t)).toBe(false);
});
test("taxa é média de curtidas + comentários dividida por seguidores, com uma casa decimal", () => {
  const m = calcularMetricasContato([{ like_count: 10, comments_count: 2 }, { like_count: 20, comments_count: 4 }], 1000);
  expect(m.engagement_rate).toBe(1.8);
  expect(m.avg_likes).toBe(15);
  expect(m.avg_comments).toBe(3);
});
test("curtidas ausentes não são zero; taxa considera só comentários", () => {
  const m = calcularMetricasContato([{ comments_count: 10 }, { like_count: 100, comments_count: 20 }], 1000);
  expect(m.likes_hidden).toBe(true);
  expect(m.avg_likes).toBe(100);
  expect(m.engagement_rate).toBe(1.5);
});
test("nível baixo abaixo de 1%, médio entre 1 e 3%, alto acima de 3%", () => {
  const calc = (likes) => calcularMetricasContato([{ like_count: likes, comments_count: 0 }], 100).nivel;
  expect(calc(0)).toBe("baixo"); expect(calc(1)).toBe("médio"); expect(calc(3)).toBe("médio"); expect(calc(4)).toBe("alto");
});
test("melhor formato usa média, e frequência usa timestamps dos posts retornados", () => {
  const m = calcularMetricasContato([
    { like_count: 10, comments_count: 2, media_type: "IMAGE", timestamp: "2026-11-01T12:00:00Z" },
    { like_count: 30, comments_count: 4, media_type: "VIDEO", timestamp: "2026-11-08T12:00:00Z" },
    { like_count: 12, comments_count: 2, media_type: "IMAGE", timestamp: "2026-11-15T12:00:00Z" },
  ], 1000);
  expect(m.best_format).toBe("VIDEO"); expect(m.posts_per_week).toBe(1.5);
});
test("encerramento é assinado pelo assistente só quando a IA estava atendendo", () => {
  const agente = { name: "Lia", area: "vendas" };
  const membro = { nome: "Carla", funcao: "Suporte" };
  expect(atendenteEncerramento({ iaAtendendo: true, agente, membro })).toEqual({ nome: "Lia", area: "Vendas" });
  expect(atendenteEncerramento({ iaAtendendo: false, agente, membro })).toEqual({ nome: "Carla", area: "Suporte" });
  expect(atendenteEncerramento({ iaAtendendo: false, agente: null, membro: { nome: null, funcao: null } })).toEqual({ nome: "nossa equipe", area: "Atendimento" });
});
test("aviso de encerramento informa quem atendeu e a área", () => {
  expect(mensagemEncerramento("Carla", "Suporte")).toBe("✅ Atendimento encerrado.\nVocê foi atendido(a) por Carla — Suporte.\nObrigado pelo contato! Se precisar de algo, é só enviar uma nova mensagem.");
});

test("pausa da IA no Direct vale 24h; depois a IA volta a atender sozinha", () => {
  const agora = Date.parse("2026-12-10T12:00:00Z");
  expect(pausaDirectAtiva(true, "2026-12-09T12:00:01Z", agora)).toBe(true);
  expect(pausaDirectAtiva(true, "2026-12-09T12:00:00Z", agora)).toBe(false);
  expect(pausaDirectAtiva(true, "2026-12-01T12:00:00Z", agora)).toBe(false);
  expect(pausaDirectAtiva(false, "2026-12-10T11:59:00Z", agora)).toBe(false);
  expect(pausaDirectAtiva(null, null, agora)).toBe(false);
});

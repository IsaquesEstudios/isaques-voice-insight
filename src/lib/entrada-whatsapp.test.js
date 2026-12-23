import { describe, expect, test } from "bun:test";
import { MOTIVO_CONCLUIDO } from "./recuperacao-regras";
import { textoDaEntrada, silencioCumprido, controlePainel, pausaPelaEquipe, ehFinalizacao } from "./entrada-whatsapp";

describe("entrada whatsapp", () => {
  test("resposta citada mantém o texto", () => {
    expect(textoDaEntrada({ type: "text", text: { body: "8100,00" }, context: { id: "wamid.x" } })).toBe("8100,00");
  });
  test("botão de resposta vira texto", () => {
    expect(textoDaEntrada({ type: "interactive", interactive: { type: "button_reply", button_reply: { title: "Sim" } } })).toBe("Sim");
  });
  test("botão de modelo vira texto", () => {
    expect(textoDaEntrada({ type: "button", button: { text: "Quero saber mais" } })).toBe("Quero saber mais");
  });
  test("pausa termina após 12 horas sem nenhuma mensagem", () => {
    const equipe = "2026-11-25T00:00:00Z";
    const as = (h) => Date.parse(`2026-11-25T${h}Z`);
    expect(silencioCumprido([equipe], [], as("11:59:00"))).toBe(false);
    expect(silencioCumprido([equipe], [], as("12:00:00"))).toBe(true);
    // Cliente escreveu às 10h: às 13h ainda não houve 12h de silêncio.
    expect(silencioCumprido([equipe], ["2026-11-25T10:00:00Z"], as("13:00:00"))).toBe(false);
    expect(silencioCumprido([equipe], ["2026-11-25T10:00:00Z"], as("22:00:00"))).toBe(true);
    // Voltou depois do silêncio com mensagens seguidas: a última não reinicia a espera.
    expect(silencioCumprido([equipe], ["2026-11-25T13:00:00Z", "2026-11-25T13:00:04Z"], as("13:00:15"))).toBe(true);
    // Pausa feita às 14h numa conversa parada: conta das 14h.
    expect(silencioCumprido([equipe, "2026-11-25T14:00:00Z"], ["2026-11-25T14:05:00Z"], as("14:06:00"))).toBe(false);
    expect(silencioCumprido([null], [], as("01:00:00"))).toBe(true);
  });
});

describe("pausa da IA pelo painel", () => {
  test("desativar pelo painel remove a marca de celular e de transferência", () => {
    expect(controlePainel(true)).toEqual({ manual_takeover: true, redirecionado_em: null, redirecionado_motivo: null });
    expect(controlePainel(false)).toEqual({ manual_takeover: false, redirecionado_em: null, redirecionado_motivo: null });
  });
  const pausa = { manual_takeover: true, redirecionado_em: null, redirecionado_motivo: "celular" };
  test("resposta da equipe pausa a IA ativa e o atendimento concluído por ela", () => {
    expect(pausaPelaEquipe(null)).toEqual(pausa);
    expect(pausaPelaEquipe({ manual_takeover: false })).toEqual(pausa);
    expect(pausaPelaEquipe({ manual_takeover: true, redirecionado_em: "2026-12-19T08:00:00Z", redirecionado_motivo: MOTIVO_CONCLUIDO })).toEqual(pausa);
  });
  test("resposta da equipe não altera pausa do painel nem transferência", () => {
    expect(pausaPelaEquipe({ manual_takeover: true, redirecionado_em: null, redirecionado_motivo: null })).toBeNull();
    expect(pausaPelaEquipe({ manual_takeover: true, redirecionado_em: "2026-12-19T10:00:00Z", redirecionado_motivo: "Cliente pediu para falar com um atendente" })).toBeNull();
    expect(pausaPelaEquipe(pausa)).toBeNull();
  });
});

describe("mensagem de finalização", () => {
  const texto = "Atendimento finalizado! Obrigado pelo contato. 💙";
  test("reconhece a configurada sem depender de emoji, acento, maiúscula ou espaço", () => {
    expect(ehFinalizacao(texto, texto)).toBe(true);
    expect(ehFinalizacao("*Ana*\n\natendimento  FINALIZADO, obrigado pelo contato", texto)).toBe(true);
  });
  test("reconhece a mensagem padrão mesmo sem configuração", () => {
    expect(ehFinalizacao("✅ Atendimento encerrado.\nVocê foi atendido(a) por Ana — Vendas.\nObrigado pelo contato!", "")).toBe(true);
    expect(ehFinalizacao("Atendimento encerrado", null)).toBe(true);
  });
  test("conversa comum não finaliza", () => {
    for (const t of ["Emissão de NF finalizada", "Assim que finalizar te aviso", "Obrigado pelo contato", "Seu atendimento encerrado ontem foi reaberto", "", null]) {
      expect(ehFinalizacao(t, texto)).toBe(false);
    }
    expect(ehFinalizacao("ok, combinado", "ok")).toBe(false);
  });
});

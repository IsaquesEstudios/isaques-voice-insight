import { describe, expect, test } from "bun:test";
import { deveRecuperar, podeReabrir, MOTIVO_CONCLUIDO } from "./recuperacao-regras";
import { textoDaEntrada, manualExpirado, controlePainel, celularPodePausar, pausaPeloCelular } from "./entrada-whatsapp";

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
  test("pausa pelo celular só expira após 24 horas sem resposta da equipe", () => {
    const agora = Date.parse("2026-11-25T12:00:00Z");
    expect(manualExpirado("2026-11-24T11:59:00Z", agora)).toBe(true);
    expect(manualExpirado("2026-11-25T05:59:00Z", agora)).toBe(false);
    expect(manualExpirado("2026-11-24T13:00:00Z", agora)).toBe(false);
  });
});

describe("pausa da IA pelo painel", () => {
  test("desativar pelo painel remove a marca de celular e de transferência", () => {
    expect(controlePainel(true)).toEqual({ manual_takeover: true, redirecionado_em: null, redirecionado_motivo: null });
    expect(controlePainel(false)).toEqual({ manual_takeover: false, redirecionado_em: null, redirecionado_motivo: null });
  });
  test("mensagem pelo celular não transforma pausa existente em temporária", () => {
    expect(celularPodePausar({ manual_takeover: true })).toBe(false);
    expect(celularPodePausar({ manual_takeover: false })).toBe(true);
    expect(celularPodePausar(null)).toBe(true);
  });
  test("resposta pelo celular pausa a IA ativa", () => {
    const pausa = { manual_takeover: true, redirecionado_em: null, redirecionado_motivo: "celular" };
    expect(pausaPeloCelular(null)).toEqual(pausa);
    expect(pausaPeloCelular({ manual_takeover: false })).toEqual(pausa);
  });
  test("resposta pelo celular não altera pausa do painel nem transferência", () => {
    expect(pausaPeloCelular({ manual_takeover: true, redirecionado_em: null, redirecionado_motivo: null })).toBeNull();
    expect(pausaPeloCelular({ manual_takeover: true, redirecionado_em: "2026-12-19T10:00:00Z", redirecionado_motivo: "Cliente pediu para falar com um atendente" })).toBeNull();
    expect(pausaPeloCelular({ manual_takeover: true, redirecionado_em: null, redirecionado_motivo: "celular" })).toBeNull();
  });
  test("resposta pelo celular em atendimento concluído segura a IA por 24h, não 6h", () => {
    const concluido = { manual_takeover: true, redirecionado_em: "2026-12-19T08:00:00Z", redirecionado_motivo: MOTIVO_CONCLUIDO };
    const novo = pausaPeloCelular(concluido);
    expect(novo).toEqual({ manual_takeover: true, redirecionado_em: null, redirecionado_motivo: "celular" });
    // Equipe respondeu 14:27, cliente escreveu 17:29: às 20:32 (6h depois) a IA continua pausada.
    const situacao = (agora) => ({
      agora: Date.parse(agora), entradaEm: "2026-12-19T17:29:00Z", temAgente: true, temChave: true,
      controle: { manual: novo.manual_takeover, redirecionadoEm: novo.redirecionado_em, motivo: novo.redirecionado_motivo },
      ultimaHumanaEm: "2026-12-19T14:27:00Z",
    });
    expect(deveRecuperar(situacao("2026-12-19T20:32:00Z")).ok).toBe(false);
    expect(manualExpirado("2026-12-19T14:27:00Z", Date.parse("2026-12-19T20:32:00Z"))).toBe(false);
    expect(manualExpirado("2026-12-19T14:27:00Z", Date.parse("2026-12-20T14:28:00Z"))).toBe(true);
    // Sem a conversão, a regra de concluído reabriria em 6h.
    expect(podeReabrir(concluido.redirecionado_em, "2026-12-19T14:27:00Z", Date.parse("2026-12-19T20:32:00Z"), MOTIVO_CONCLUIDO)).toBe(true);
  });
});

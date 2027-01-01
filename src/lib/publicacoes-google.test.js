import { describe, expect, test } from "bun:test";
import { corpoNegocio, normalizarNegocio, normalizarYoutube } from "./publicacoes-google";

const video = [{ tipo: "VIDEO", caminho: "u/agendadas/a.mp4" }], foto = [{ tipo: "IMAGE", caminho: "u/agendadas/a.jpg" }];
const y = (o = {}, e = {}) => normalizarYoutube({ tipo: "VIDEO", legenda: "", midias: video, agendadoPara: null, opcoes: { youtube: { titulo: " Aula ", visibilidade: "public", infantil: false, ...o } }, ...e });
const n = (tipo, negocio = {}, e = {}) => normalizarNegocio({ tipo, legenda: "Oi", midias: [], agendadoPara: null, opcoes: { negocio }, ...e });
const evento = { titulo: "Festa", inicio: "2027-02-01T10:00", fim: "2027-02-01T12:30" };

describe("vídeo do YouTube", () => {
  test("aceita e limpa", () => expect(y().opcoes.youtube).toEqual({ titulo: "Aula", visibilidade: "public", infantil: false }));
  test.each([
    [{ titulo: "" }, {}, "título"], [{ titulo: "a".repeat(101) }, {}, "100"], [{ titulo: "a<b" }, {}, "< e >"], [{ visibilidade: "x" }, {}, "quem pode ver"],
    [{ infantil: undefined }, {}, "crianças"], [{}, { legenda: "é".repeat(2501) }, "longa demais"], [{}, { midias: foto }, "MP4"], [{}, { midias: [{ tipo: "VIDEO", url: "https://x.com/a.mp4" }] }, "MP4"],
    [{}, { agendadoPara: "2020-01-01T00:00:00Z" }, "futuro"],
  ])("recusa %j %j", (o, e, aviso) => expect(() => y(o, e)).toThrow(aviso));
});

describe("publicação no Google Meu Negócio", () => {
  test.each([
    ["NOVIDADE", {}, { legenda: " " }, "texto"], ["NOVIDADE", {}, { legenda: "a".repeat(1501) }, "1.500"], ["NOVIDADE", {}, { midias: [...foto, ...foto] }, "uma foto"],
    ["NOVIDADE", { botao: { tipo: "BOOK", url: "http://x.com" } }, {}, "https://"], ["NOVIDADE", { botao: { tipo: "toString" } }, {}, "Botão"], ["toString", {}, {}, "Tipo"],
    ["EVENTO", {}, {}, "título"], ["EVENTO", { evento: { ...evento, fim: evento.inicio } }, {}, "depois do início"], ["OFERTA", { evento, oferta: { url: "x" } }, {}, "https://"],
  ])("recusa %s %j %j", (t, o, e, aviso) => expect(() => n(t, o, e)).toThrow(aviso));
  test("ligar dispensa link e oferta não leva botão", () => {
    expect(n("NOVIDADE", { botao: { tipo: "CALL", url: "x" } }).opcoes.negocio.botao).toEqual({ tipo: "CALL" });
    expect(n("OFERTA", { evento, botao: { tipo: "CALL" }, oferta: { cupom: "DEZ" } }).opcoes.negocio).toEqual({ evento, oferta: { cupom: "DEZ" } });
  });
  test("corpo do evento leva data, horário e foto", () => {
    expect(corpoNegocio(n("EVENTO", { evento }), "https://f/a.jpg")).toMatchObject({ topicType: "EVENT", summary: "Oi",
      event: { title: "Festa", schedule: { startDate: { year: 2027, month: 2, day: 1 }, endTime: { hours: 12, minutes: 30 } } }, media: [{ sourceUrl: "https://f/a.jpg" }] });
  });
});

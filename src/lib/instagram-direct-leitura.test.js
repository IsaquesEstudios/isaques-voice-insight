import { describe, expect, it } from "vitest";
import {
  atualizarLeiturasDirect,
  chaveLeiturasDirect,
  lerLeiturasDirect,
  marcarConversaLidaNasLeituras,
  temNaoLidasDirect,
} from "./instagram-direct-leitura";

const conversa = (msgs) => ({ id: "conversa-1", msgs });
const cliente = (id) => ({ id, de: "cliente" });
const saida = (id) => ({ id, de: "ia" });

describe("leitura das conversas do Direct", () => {
  it("não acende aviso sem mensagens recebidas", () => {
    const r = atualizarLeiturasDirect([conversa([])], {});
    expect(temNaoLidasDirect(r.leituras)).toBe(false);
  });

  it("acende para uma conversa existente cuja última mensagem é do cliente", () => {
    const r = atualizarLeiturasDirect([conversa([cliente("e1")])], {});
    expect(temNaoLidasDirect(r.leituras)).toBe(true);
  });

  it("não trata como nova uma conversa antiga já respondida", () => {
    const r = atualizarLeiturasDirect([conversa([cliente("e1"), saida("s1")])], {});
    expect(temNaoLidasDirect(r.leituras)).toBe(false);
  });

  it("abrir a conversa apaga o aviso", () => {
    const atual = atualizarLeiturasDirect([conversa([cliente("e1")])], {}).leituras;
    const r = marcarConversaLidaNasLeituras(conversa([cliente("e1")]), atual);
    expect(r.alterado).toBe(true);
    expect(temNaoLidasDirect(r.leituras)).toBe(false);
  });

  it("uma nova mensagem depois da leitura reacende o aviso", () => {
    const atual = atualizarLeiturasDirect([conversa([cliente("e1")])], {}).leituras;
    const lidas = marcarConversaLidaNasLeituras(conversa([cliente("e1")]), atual).leituras;
    const r = atualizarLeiturasDirect([conversa([cliente("e1"), cliente("e2")])], lidas);
    expect(temNaoLidasDirect(r.leituras)).toBe(true);
  });

  it("responder sem abrir não apaga o aviso", () => {
    const atual = atualizarLeiturasDirect([conversa([cliente("e1")])], {}).leituras;
    const r = atualizarLeiturasDirect([conversa([cliente("e1"), saida("s1")])], atual);
    expect(r.alterado).toBe(false);
    expect(temNaoLidasDirect(r.leituras)).toBe(true);
  });

  it("excluir limpa o aviso antigo e uma entrada posterior o reacende", () => {
    const atual = atualizarLeiturasDirect([conversa([cliente("e1")])], {}).leituras;
    const excluida = marcarConversaLidaNasLeituras(conversa([cliente("e1")]), atual).leituras;
    expect(temNaoLidasDirect(excluida)).toBe(false);
    const nova = atualizarLeiturasDirect([conversa([cliente("e1"), cliente("e2")])], excluida);
    expect(temNaoLidasDirect(nova.leituras)).toBe(true);
  });

  it("separa os avisos por usuário e conta conectada", () => {
    expect(chaveLeiturasDirect("usuario-1", "instagram-1")).not.toBe(chaveLeiturasDirect("usuario-2", "instagram-1"));
    expect(chaveLeiturasDirect("usuario-1", "instagram-1")).not.toBe(chaveLeiturasDirect("usuario-1", "instagram-2"));
  });

  it("ignora um armazenamento local inválido", () => {
    expect(lerLeiturasDirect("inválido")).toEqual({});
    expect(lerLeiturasDirect('{"c":{"entradaId":1,"pendente":true}}')).toEqual({});
  });
});

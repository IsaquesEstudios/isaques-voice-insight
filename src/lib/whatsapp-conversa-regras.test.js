import { expect, test } from "bun:test";
import { correspondeFiltroConversa, normalizarBuscaConversa, validarArquivoWhatsapp, motivoErroArquivoWhatsapp, mimeArquivoWhatsapp } from "./whatsapp-conversa-regras";

test("busca prioriza telefone completo ou parcial sem depender da formatação", () => {
  for (const entrada of ["+55 (11) 99999-1234", "5511999991234", "55.11.99999.1234"]) {
    expect(normalizarBuscaConversa(entrada).telefone).toBe("5511999991234");
  }
  expect(normalizarBuscaConversa("99999-1234").telefone).toBe("999991234");
  expect(normalizarBuscaConversa("1234").telefone).toBe("1234");
});

test("nomes e etiquetas continuam como texto, inclusive quando contêm números", () => {
  expect(normalizarBuscaConversa("Maria")).toEqual({ termo: "Maria", telefone: "" });
  expect(normalizarBuscaConversa("Cliente 123")).toEqual({ termo: "Cliente 123", telefone: "" });
  expect(normalizarBuscaConversa("VIP")).toEqual({ termo: "VIP", telefone: "" });
  expect(normalizarBuscaConversa(" ")).toEqual({ termo: "", telefone: "" });
  expect(normalizarBuscaConversa("%123*").telefone).toBe("");
});

test("PDF com tipo vazio informado pelo navegador é reconhecido pela extensão", () => {
  expect(mimeArquivoWhatsapp("arquivo.PDF", "")).toBe("application/pdf");
  expect(mimeArquivoWhatsapp("arquivo.zip", "application/octet-stream")).toBe("application/octet-stream");
});

test("Todos inclui IA e atendimento humano", () => {
  expect(correspondeFiltroConversa("todos", true, false)).toBe(true);
  expect(correspondeFiltroConversa("todos", false, true)).toBe(true);
});
test("IA inclui somente números com IA ativa sem intervenção humana", () => {
  expect(correspondeFiltroConversa("ia", true, false)).toBe(true);
  expect(correspondeFiltroConversa("ia", true, true)).toBe(false);
  expect(correspondeFiltroConversa("ia", false, false)).toBe(false);
});
test("Pendente inclui atendimento humano, não IA ativa", () => {
  expect(correspondeFiltroConversa("pendente", true, true)).toBe(true);
  expect(correspondeFiltroConversa("pendente", false, false)).toBe(true);
  expect(correspondeFiltroConversa("pendente", true, false)).toBe(false);
});
test("Responder exclui conversas finalizadas mesmo sem IA atendendo", () => {
  expect(correspondeFiltroConversa("pendente", false, false, true)).toBe(false);
  expect(correspondeFiltroConversa("pendente", true, true, true)).toBe(false);
  expect(correspondeFiltroConversa("pendente", false, true, false)).toBe(true);
  expect(correspondeFiltroConversa("todos", false, true, true)).toBe(true);
});
test("imagem respeita o limite de 5 MB", () => {
  expect(() => validarArquivoWhatsapp("image", "image/jpeg", 5 * 1024 * 1024)).not.toThrow();
  expect(() => validarArquivoWhatsapp("image", "image/jpeg", 5 * 1024 * 1024 + 1)).toThrow("5 MB");
});
test("documento explica o limite da plataforma separadamente da API", () => {
  expect(() => validarArquivoWhatsapp("document", "application/pdf", 16 * 1024 * 1024 + 1)).toThrow("API do WhatsApp aceita documentos de até 100 MB");
});
test("formato recusado e falha de transporte têm motivo legível", () => {
  expect(() => validarArquivoWhatsapp("document", "application/zip", 100)).toThrow("formato");
  expect(motivoErroArquivoWhatsapp("HTTP 413")).toContain("Reduza o arquivo");
});
import { z } from "zod";

const digitos = (v: string) => v.replace(/\D/g, "");

function verificador(numeros: string, pesos: number[]) {
  const resto = pesos.reduce((s, p, i) => s + p * Number(numeros[i]), 0) % 11;
  return resto < 2 ? 0 : 11 - resto;
}

export function documentoValido(documento: string) {
  const d = digitos(documento);
  if (/^(\d)\1+$/.test(d)) return false;
  if (d.length === 11) {
    const a = verificador(d, [10, 9, 8, 7, 6, 5, 4, 3, 2]), b = verificador(d, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    return d.endsWith(`${a}${b}`);
  }
  if (d.length === 14) {
    const a = verificador(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]), b = verificador(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    return d.endsWith(`${a}${b}`);
  }
  return false;
}

export const TAMANHO_MAXIMO_DOCUMENTO = 3 * 1024 * 1024;
export const DOCUMENTOS = {
  pf: [["identidade", "Documento com foto (RG ou CNH)"], ["residencia", "Comprovante de endereço dos últimos 3 meses"]],
  pj: [["cartao_cnpj", "Cartão CNPJ"], ["residencia", "Comprovante de endereço da empresa dos últimos 3 meses"]],
} as const;

const texto = (rotulo: string, max = 120) => z.string().trim().min(2, `Informe ${rotulo}.`).max(max);

export const pedidoNumero = z.object({
  id: z.string().uuid(),
  numero: z.string().regex(/^\+55[1-9][1-9][2-5]\d{7}$/, "Escolha um número da lista."),
  pessoa: z.enum(["pf", "pj"]),
  nome: texto("o nome completo"),
  razaoSocial: z.string().trim().max(160).default(""),
  documento: z.string().transform(digitos).refine(documentoValido, "CPF ou CNPJ inválido."),
  telefone: z.string().transform(digitos).refine((v) => /^\d{10,11}$/.test(v), "Informe o telefone com DDD."),
  cep: z.string().transform(digitos).refine((v) => v.length === 8, "Informe o CEP com 8 números."),
  endereco: texto("a rua", 200),
  casa: z.string().trim().max(60).regex(/^(\d|s\/?n)/i, "Informe o número do endereço. Se não tiver, escreva S/N."),
  cidade: texto("a cidade"),
  uf: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Informe o estado com 2 letras."),
  aceito: z.literal(true, { errorMap: () => ({ message: "É preciso aceitar os termos de uso do número." }) }),
  documentos: z.array(z.object({
    tipo: z.string().max(30),
    mime: z.enum(["application/pdf", "image/jpeg", "image/png"], { errorMap: () => ({ message: "Envie os documentos em PDF, JPG ou PNG." }) }),
    base64: z.string().min(100, "Documento vazio.").max(Math.ceil(TAMANHO_MAXIMO_DOCUMENTO * 4 / 3) + 4, "Cada documento pode ter até 3 MB.").regex(/^[A-Za-z0-9+/]+=*$/, "Documento inválido."),
  })).max(2),
}).superRefine((d, ctx) => {
  if (d.documento.length !== (d.pessoa === "pf" ? 11 : 14)) ctx.addIssue({ code: "custom", path: ["documento"], message: d.pessoa === "pf" ? "Informe um CPF." : "Informe um CNPJ." });
  if (d.pessoa === "pj" && d.razaoSocial.length < 2) ctx.addIssue({ code: "custom", path: ["razaoSocial"], message: "Informe a razão social." });
  for (const [tipo, nome] of DOCUMENTOS[d.pessoa]) if (!d.documentos.some((x) => x.tipo === tipo)) ctx.addIssue({ code: "custom", path: ["documentos"], message: `Envie: ${nome}.` });
});
/** (11) 3333-4444 a partir de +551133334444. */
export function numeroBonito(numero: string) {
  const m = /^\+?55(\d{2})(\d{4,5})(\d{4})$/.exec(numero.replace(/[^\d+]/g, ""));
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : numero;
}
export type PedidoNumero = z.input<typeof pedidoNumero>;

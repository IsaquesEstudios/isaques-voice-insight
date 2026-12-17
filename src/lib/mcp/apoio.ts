import { ToolError } from "@lovable.dev/mcp-js";
import { ZodError } from "zod";
import { motivoFalhaWhatsapp } from "@/lib/whatsapp-erros";

/** Converte qualquer falha do painel, da Meta ou de validação em um motivo claro em português. */
export function explicarErro(e: unknown): string {
  const msg = e instanceof ZodError
    ? e.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message)).join(" ")
    : e instanceof Error ? e.message : String(e ?? "");
  if (/^Unauthorized/.test(msg)) {
    return /colaborador desativado/i.test(msg)
      ? "Seu acesso de colaborador está desativado. Fale com o administrador da conta."
      : "A sessão da Omniasyn não é mais válida. Desconecte e conecte a Omniasyn novamente no seu assistente.";
  }
  const codigo = /\(código (\d+)\)/.exec(msg)?.[1];
  if (codigo) {
    const motivo = motivoFalhaWhatsapp(`failed:${codigo}`);
    return /recusada pela Meta/.test(motivo) ? `A Meta recusou o envio (código ${codigo}): ${msg}` : `Mensagem ${motivo}.`;
  }
  if (/outside of allowed window|2018278|2534022/i.test(msg)) {
    return "A janela de 24 horas da Meta para este contato terminou: só é possível responder até 24h depois da última mensagem dele. Aguarde uma nova mensagem do contato.";
  }
  if (/2018001|no matching user|cannot be found|2534014/i.test(msg)) {
    return "A Meta não encontrou este contato na conta conectada. Ele precisa ter enviado uma mensagem para a conta antes.";
  }
  if (/error validating access token|session has (expired|been invalidated)|OAuthException|\[(460|463|467)\]/i.test(msg)) {
    return "A autorização da Meta expirou ou foi revogada. Reconecte a conta no painel da Omniasyn e tente de novo.";
  }
  if (/rate limit|too many (calls|requests)|request limit reached/i.test(msg)) {
    return "A Meta limitou temporariamente as chamadas desta conta. Aguarde alguns minutos e tente de novo.";
  }
  if (/permission|#10\b|#200\b/i.test(msg) && /meta|instagram|facebook|application/i.test(msg)) {
    return `A Meta negou a permissão para esta ação. Reconecte a conta no painel concedendo todas as permissões. Detalhe: ${msg}`;
  }
  return msg || "Ocorreu uma falha inesperada no painel. Tente novamente em instantes.";
}

/** Executa a ação e garante que toda falha chegue ao assistente com o motivo. */
export async function tentar<T>(acao: () => Promise<T>): Promise<T> {
  try {
    return await acao();
  } catch (e) {
    if (e instanceof ToolError) throw e;
    throw new ToolError(explicarErro(e));
  }
}

export const resposta = (dados: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(dados) }] });

const limpar = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^@/, "").trim();
const soDigitos = (v: string) => v.replace(/\D/g, "");

/** Acha um único contato pelo nome, usuário, telefone ou identificador; se houver dúvida, lista as opções. */
export function escolherContato<T>(itens: readonly T[], termo: string, chaves: (item: T) => (string | null | undefined)[], rotulo: (item: T) => string, onde: string): T {
  const alvo = limpar(termo);
  const numero = /[a-z]/i.test(termo) ? "" : soDigitos(termo);
  const bate = (item: T, exato: boolean) => chaves(item).some((c) => {
    if (!c) return false;
    const valor = limpar(c);
    if (exato) return valor === alvo || (numero.length >= 8 && soDigitos(c) === numero);
    return valor.includes(alvo) || (numero.length >= 4 && soDigitos(c).includes(numero));
  });
  const exatos = itens.filter((i) => bate(i, true));
  if (exatos.length === 1 && exatos[0] !== undefined) return exatos[0];
  const parciais = exatos.length > 1 ? exatos : itens.filter((i) => bate(i, false));
  if (parciais.length === 1 && parciais[0] !== undefined) return parciais[0];
  if (!parciais.length) {
    throw new ToolError(`Nenhum contato "${termo}" foi encontrado ${onde}. Só é possível falar com quem já tem conversa com a conta; confira o nome ou use a ferramenta de listar conversas.`);
  }
  throw new ToolError(`Há ${parciais.length} contatos que combinam com "${termo}" ${onde}: ${parciais.slice(0, 8).map(rotulo).join("; ")}. Pergunte ao usuário qual deles e repita informando o identificador.`);
}

export const JANELA_24H = 24 * 3600 * 1000;
export const dentroDaJanela = (ultimaDoCliente: string | null | undefined) =>
  !!ultimaDoCliente && Date.now() - Date.parse(ultimaDoCliente) < JANELA_24H;

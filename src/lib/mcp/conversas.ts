import { ToolError } from "@lovable.dev/mcp-js";
import { listarConversasWhatsapp } from "@/lib/whatsapp.functions";
import { listarDirectInstagram } from "@/lib/instagram.functions";
import { listarDirectFacebook } from "@/lib/facebook.functions";
import { contaFacebook, contaInstagram } from "./contas";
import { escolherContato } from "./apoio";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Conversa do WhatsApp pelo identificador, nome ou telefone do contato. */
export async function conversaWhatsapp(contato: string) {
  const termo = contato.trim();
  if (UUID.test(termo)) return { id: termo, nome: null as string | null, telefone: null as string | null, numeroId: null as string | null };
  const busca = /[a-z]/i.test(termo) ? termo : termo.replace(/\D/g, "");
  const { itens } = await listarConversasWhatsapp({ data: { busca } });
  const c = escolherContato(itens, termo, (i) => [i.contato_nome, i.contato_wa_id], (i) => `${i.contato_nome ?? "Sem nome"} (${i.contato_wa_id}, id ${i.id})`, "no WhatsApp");
  return { id: c.id, nome: c.contato_nome, telefone: c.contato_wa_id, numeroId: c.phone_number_id };
}

export async function conversaInstagram(contato: string, conta?: string) {
  const c = await contaInstagram(conta);
  const lista = await listarDirectInstagram({ data: { pageId: c.pageId, igId: c.igId } });
  const achada = escolherContato(lista.filter((i) => i.clienteId), contato, (i) => [i.nome, i.usuario, i.clienteId], (i) => `${i.usuario || i.nome} (id ${i.clienteId})`, `no Direct de @${c.username}`);
  return { conta: c, conversa: achada };
}

export async function conversaFacebook(contato: string, conta?: string) {
  const c = await contaFacebook(conta);
  const lista = await listarDirectFacebook({ data: { pageId: c.pageId, fbId: c.fbId } });
  const achada = escolherContato(lista.filter((i) => i.clienteId), contato, (i) => [i.nome, i.clienteId], (i) => `${i.nome} (id ${i.clienteId})`, `no Messenger de ${c.username}`);
  return { conta: c, conversa: achada };
}

export function exigirTexto(texto: string, limite: number, canal: string) {
  if (texto.length > limite) throw new ToolError(`A mensagem tem ${texto.length} caracteres e o ${canal} aceita até ${limite}. Encurte ou divida em partes.`);
}

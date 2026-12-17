import { ToolError } from "@lovable.dev/mcp-js";
import { statusConexaoInstagram } from "@/lib/instagram.functions";
import { statusConexaoFacebook } from "@/lib/facebook.functions";

const limpo = (v: string) => v.replace(/^@/, "").trim().toLowerCase();

function escolher<T extends { username: string }>(contas: T[], pedido: string | undefined, id: (c: T) => string, rede: string, onde: string): T {
  if (!contas.length) throw new ToolError(`Nenhuma conta do ${rede} está conectada. Conecte no painel em ${onde}.`);
  const nomes = contas.map((c) => `@${c.username}`).join(", ");
  if (pedido) {
    const achada = contas.find((c) => limpo(c.username) === limpo(pedido) || id(c) === pedido.trim());
    if (!achada) throw new ToolError(`A conta "${pedido}" não está conectada ao ${rede}. Contas disponíveis: ${nomes}.`);
    return achada;
  }
  const unica = contas[0];
  if (contas.length > 1 || !unica) throw new ToolError(`Há mais de uma conta do ${rede} conectada (${nomes}). Informe qual usar no campo "conta".`);
  return unica;
}

export async function contaInstagram(pedido?: string) {
  const { contas } = await statusConexaoInstagram();
  return escolher(contas, pedido, (c) => c.igId, "Instagram", "Instagram → Configurações");
}

export async function contaFacebook(pedido?: string) {
  const { contas, aviso } = await statusConexaoFacebook();
  if (aviso && !contas.length) throw new ToolError(aviso);
  return escolher(contas, pedido, (c) => c.fbId, "Facebook", "Facebook → Configurações");
}

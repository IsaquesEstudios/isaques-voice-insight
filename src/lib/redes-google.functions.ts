import { createServerFn } from "@tanstack/react-start";
import { exigirPagina } from "@/lib/permissao-middleware";
import { podeAcessar } from "./equipe";
import { PAGINA_CONFIGURACOES, validaServico, type ServicoGoogle } from "./redes-google-regras";

const PAGINAS: Record<ServicoGoogle, readonly string[]> = {
  youtube: ["/youtube-configuracoes", "/youtube-metricas", "/youtube-comentarios", "/youtube-publicar"],
  google_negocio: ["/google-negocio-configuracoes", "/google-negocio-metricas", "/google-negocio-avaliacoes", "/google-negocio-publicar"],
};
type Contexto = { userId: unknown; isOwner: boolean; memberPermissions: string[] | null };
/** O acesso às configurações de uma rede não vale para a outra. */
function conferir(servico: ServicoGoogle, context: Contexto, paginas: readonly string[] = [PAGINA_CONFIGURACOES[servico]]) {
  const acesso = { isOwner: context.isOwner, permissoes: context.memberPermissions ?? [] };
  if (!paginas.some((p) => podeAcessar(p, acesso))) throw new Error("Você não tem permissão para acessar esta seção. Peça ao administrador da conta para liberar.");
  return String(context.userId);
}

export const urlConexaoRedeGoogle = createServerFn({ method: "POST" }).middleware([exigirPagina(Object.values(PAGINA_CONFIGURACOES))]).inputValidator(validaServico)
  .handler(async ({ data, context }) => {
    const userId = conferir(data.servico, context);
    const { COOKIE_CONEXAO, criarEstado, enderecoConexao } = await import("./redes-google-conexao.server");
    const { setCookie } = await import("@tanstack/react-start/server");
    const codigo = crypto.randomUUID();
    setCookie(COOKIE_CONEXAO, codigo, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/public/google-redes", maxAge: 600 });
    return { url: enderecoConexao(data.servico, await criarEstado(userId, data.servico, codigo)) };
  });

export const statusRedeGoogle = createServerFn({ method: "POST" }).middleware([exigirPagina(Object.values(PAGINAS).flat())]).inputValidator(validaServico)
  .handler(async ({ data, context }) => {
    const userId = conferir(data.servico, context, PAGINAS[data.servico]);
    const { situacaoConexao } = await import("./redes-google-conexao.server");
    return situacaoConexao(userId, data.servico);
  });

export const contasDisponiveis = createServerFn({ method: "POST" }).middleware([exigirPagina(Object.values(PAGINA_CONFIGURACOES))]).inputValidator(validaServico)
  .handler(async ({ data, context }) => {
    const userId = conferir(data.servico, context);
    const { contasDaConexao } = await import("./redes-google-conexao.server");
    return (await contasDaConexao(userId, data.servico)).map(({ id, nome, detalhe }) => ({ id, nome, detalhe }));
  });

export const escolherConta = createServerFn({ method: "POST" }).middleware([exigirPagina(Object.values(PAGINA_CONFIGURACOES))])
  .inputValidator((i: { servico: ServicoGoogle; contaId: string }) => {
    if (!/^[\w-]{3,100}$/.test(i?.contaId ?? "")) throw new Error("Escolha uma conta da lista.");
    return { ...validaServico(i), contaId: i.contaId };
  })
  .handler(async ({ data, context }) => {
    const userId = conferir(data.servico, context);
    const { gravarConta } = await import("./redes-google-conexao.server");
    return gravarConta(userId, data.servico, data.contaId);
  });

export const desconectarRedeGoogle = createServerFn({ method: "POST" }).middleware([exigirPagina(Object.values(PAGINA_CONFIGURACOES))]).inputValidator(validaServico)
  .handler(async ({ data, context }) => {
    const userId = conferir(data.servico, context);
    const { desconectar } = await import("./redes-google-conexao.server");
    return desconectar(userId, data.servico);
  });

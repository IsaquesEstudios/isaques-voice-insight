import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { gerarConviteEquipe, salvarMembroEquipe } from "@/lib/equipe.functions";
import { PAGINAS_EQUIPE, PERM_ADMIN } from "@/lib/equipe";
import { explicarErro, resposta, tentar } from "../apoio";

const paginas = PAGINAS_EQUIPE.map((p) => `${p.id} (${p.nome})`).join(", ");

export default defineTool({
  name: "adicionar_membro_equipe",
  title: "Adicionar colaborador",
  description: "Cadastra um colaborador na equipe e envia o convite de acesso para o e-mail dele. Somente o administrador da conta pode usar.",
  inputSchema: {
    nome: z.string().trim().min(2).max(120).describe("Nome do colaborador."),
    funcao: z.string().trim().min(2).max(80).describe("Função, por exemplo Atendente."),
    email: z.string().trim().email().describe("E-mail que ele usará para entrar."),
    telefone: z.string().min(10).max(20).describe("WhatsApp com código do país, DDD e número, por exemplo 5511999998888."),
    administrador: z.boolean().optional().describe("true dá os mesmos poderes do dono da conta."),
    permissoes: z.array(z.string().max(60)).max(50).optional().describe(`Páginas liberadas. Valores aceitos: ${paginas}.`),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  handler: ({ nome, funcao, email, telefone, administrador, permissoes }) => tentar(async () => {
    const lista = [...(permissoes ?? []), ...(administrador ? [PERM_ADMIN] : [])];
    const salvo = await salvarMembroEquipe({ data: { id: null, nome, funcao, email, telefone, permissoes: lista, ativo: true, assinarNome: true } });
    // O link de acesso é pessoal: segue só para o e-mail do colaborador, nunca para o assistente.
    let convite = "O colaborador já tinha acesso; nenhum convite novo foi necessário.";
    if (salvo.convite) {
      try {
        const envio = await gerarConviteEquipe({ data: { id: salvo.convite.id, enviarEmail: true } });
        convite = envio.enviadoEmail === "enviado"
          ? `Convite enviado para ${email}.`
          : `O colaborador foi cadastrado, mas o e-mail ${email} está bloqueado para envios. Reenvie o convite pelo WhatsApp em Equipe no painel.`;
      } catch (e) {
        convite = `O colaborador foi cadastrado, mas o convite não saiu: ${explicarErro(e)} Reenvie em Equipe no painel.`;
      }
    }
    return resposta({ ok: true, nome, email, convite });
  }),
});

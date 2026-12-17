import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { painelPostagensInstagram, salvarPostagemInstagram } from "@/lib/instagram-publicacoes.functions";
import { contaInstagram } from "../contas";
import { resposta, tentar } from "../apoio";

export const consultarPublicacoesTool = defineTool({
  name: "consultar_publicacoes_instagram",
  title: "Publicações e limite do Instagram",
  description: "Mostra o limite de publicações consultado na Meta para a conta e as publicações agendadas, em andamento, publicadas ou com erro (com o motivo).",
  inputSchema: { conta: z.string().max(100).optional().describe("Usuário da conta do Instagram, quando houver mais de uma.") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
  handler: ({ conta }) => tentar(async () => {
    const c = await contaInstagram(conta);
    const p = await painelPostagensInstagram({ data: { igId: c.igId } });
    return resposta({ conta: `@${c.username}`, limite: p.limite ?? "A Meta não informou o limite agora.",
      ...(p.ativacaoPendente ? { aviso: "O agendamento de publicações ainda não foi ativado no banco de dados." } : p.falha ? { aviso: "Não foi possível carregar as publicações agora." } : {}),
      publicacoes: p.postagens });
  }),
});

export const agendarPublicacaoTool = defineTool({
  name: "agendar_publicacao_instagram",
  title: "Publicar ou agendar no Instagram",
  description: "Publica agora ou agenda uma foto, carrossel, Reels ou Story no Instagram a partir de links públicos (https) dos arquivos. Fotos em JPEG até 8 MB; vídeos em MP4 ou MOV. O link precisa continuar no ar até a hora da publicação. Se a Meta recusar, o motivo aparece em consultar_publicacoes_instagram.",
  inputSchema: {
    tipo: z.enum(["FOTO", "CARROSSEL", "REELS", "STORY"]).describe("Formato da publicação."),
    midias: z.array(z.object({
      url: z.string().url().max(2000).describe("Link público direto do arquivo, começando com https://."),
      tipo: z.enum(["IMAGE", "VIDEO"]).describe("IMAGE para foto, VIDEO para vídeo."),
      textoAlternativo: z.string().max(1000).optional().describe("Descrição da imagem para acessibilidade."),
    })).min(1).max(20).describe("Um arquivo, ou de 2 a 20 no carrossel."),
    legenda: z.string().max(2200).optional().describe("Legenda (até 2.200 caracteres, 30 hashtags e 20 menções). Story não tem legenda."),
    agendarPara: z.string().max(40).optional().describe("Data e hora em ISO 8601 com fuso. Sem este campo, publica agora."),
    colaboradores: z.array(z.string().max(31)).max(3).optional().describe("Até 3 usuários convidados como colaboradores."),
    marcacoes: z.array(z.string().max(31)).max(20).optional().describe("Usuários marcados (não vale para carrossel)."),
    primeiroComentario: z.string().max(2200).optional().describe("Comentário publicado logo após a postagem."),
    desativarComentarios: z.boolean().optional().describe("Publicar com os comentários desativados."),
    geradoPorIa: z.boolean().optional().describe("Marcar o conteúdo como criado com IA."),
    compartilharReelsNoFeed: z.boolean().optional().describe("Só para Reels: também mostrar no feed (padrão sim)."),
    conta: z.string().max(100).optional().describe("Usuário da conta do Instagram, quando houver mais de uma."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  handler: (e) => tentar(async () => {
    const c = await contaInstagram(e.conta);
    const salvo = await salvarPostagemInstagram({ data: {
      igId: c.igId, tipo: e.tipo, legenda: e.legenda ?? "",
      midias: e.midias.map((m) => ({ tipo: m.tipo, url: m.url, ...(m.textoAlternativo ? { alt: m.textoAlternativo } : {}) })),
      opcoes: {
        ...(e.colaboradores?.length ? { colaboradores: e.colaboradores } : {}),
        ...(e.marcacoes?.length ? { marcacoes: e.marcacoes } : {}),
        ...(e.primeiroComentario ? { primeiroComentario: e.primeiroComentario } : {}),
        ...(e.desativarComentarios ? { comentariosDesativados: true } : {}),
        ...(e.geradoPorIa ? { geradoPorIa: true } : {}),
        ...(e.compartilharReelsNoFeed === false ? { compartilharNoFeed: false } : {}),
      },
      agendadoPara: e.agendarPara ?? null,
    } });
    return resposta({ ok: true, id: salvo.id, conta: `@${c.username}`,
      situacao: salvo.agendada ? `Agendada para ${e.agendarPara}.` : "Enviada para publicação agora. Vídeos levam alguns minutos; confira o resultado em consultar_publicacoes_instagram." });
  }),
});

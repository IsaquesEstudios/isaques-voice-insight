import { createServerFn } from "@tanstack/react-start";
import { requirePublicacoes } from "@/lib/permissao-middleware";
import { LIMITES_POSTAGEM, normalizarPostagem, type EntradaPostagem, type MidiaPostagem, type TipoMidia } from "./instagram-publicacoes";
import { arquivosDe, NOMES_REDE, planoRepeticao, REDES_PUBLICACAO, REENVIAR, statusParaTela, type Conteudo, type LinhaDestino, type Rede } from "./publicacoes-regras";

type Conta = { igId: string };
type DestinoEntrada = Omit<EntradaPostagem, "midias"> & { rede: Rede; contaId: string };
const DESTINOS = "publicacao_destinos";
const PASTA = "agendadas";
const NAO_ATIVADO = "O agendamento de publicações ainda não foi ativado no banco de dados.";

const validaIg = (id: unknown) => {
  if (!/^\d{3,30}$/.test(String(id ?? ""))) throw new Error("Conecte o Instagram novamente.");
  return String(id);
};
const validaId = (i: { id: string }) => {
  if (!/^[0-9a-f-]{36}$/i.test(i?.id ?? "")) throw new Error("Publicação não encontrada.");
  return { id: i.id };
};

/** Confere cada destino contra as regras da própria rede; os arquivos são os mesmos para todos. */
function validaPublicacao(i: { midias: MidiaPostagem[]; destinos: DestinoEntrada[] }) {
  if (!Array.isArray(i?.destinos) || !i.destinos.length) throw new Error("Escolha ao menos uma conta para publicar.");
  if (i.destinos.length > 50) throw new Error("Escolha no máximo 50 contas por publicação.");
  const vistos = new Set<string>();
  const destinos = i.destinos.map((d) => {
    if (!REDES_PUBLICACAO.includes(d?.rede)) throw new Error(`Ainda não é possível publicar no ${NOMES_REDE[d?.rede] ?? "destino escolhido"} por aqui.`);
    const contaId = validaIg(d.contaId);
    if (vistos.has(`${d.rede}:${contaId}`)) throw new Error("A mesma conta foi escolhida mais de uma vez.");
    vistos.add(`${d.rede}:${contaId}`);
    return { rede: d.rede, contaId, ...normalizarPostagem({ ...d, midias: i.midias }) };
  });
  return { midias: destinos[0]?.midias ?? [], destinos };
}

/** Confere no armazenamento se cada arquivo chegou inteiro e dentro do limite, sem confiar na tela. */
async function conferirArquivos(userId: string, midias: MidiaPostagem[], caminhos: string[]) {
  const pasta = `${userId}/${PASTA}`;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { BUCKET_MIDIA } = await import("./publicacoes-fila.server");
  await Promise.all(caminhos.map(async (caminho) => {
    const nome = caminho.slice(pasta.length + 1);
    if (!caminho.startsWith(`${pasta}/`) || !/^[\w-]+\.(jpe?g|mp4|mov)$/i.test(nome)) throw new Error("Arquivo inválido.");
    const { data, error } = await supabaseAdmin.storage.from(BUCKET_MIDIA).list(pasta, { search: nome, limit: 5 });
    const arquivo = data?.find((f) => f.name === nome);
    if (error || !arquivo) throw new Error("Um dos arquivos não terminou de ser enviado. Envie novamente.");
    const video = midias.some((m) => m.caminho === caminho && m.tipo === "VIDEO");
    const tamanho = Number((arquivo.metadata as { size?: number } | null)?.size ?? 0);
    if (tamanho > (video ? LIMITES_POSTAGEM.videoBytes : LIMITES_POSTAGEM.imagemBytes)) {
      throw new Error(video ? "Vídeos têm limite de 100 MB." : "Fotos têm limite de 8 MB.");
    }
  }));
}

async function criar(userId: string, dados: ReturnType<typeof validaPublicacao>) {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const fila = await import("./publicacoes-fila.server");
  const arquivos = arquivosDe(dados.midias, dados.destinos.map((d) => d.opcoes));
  await conferirArquivos(userId, dados.midias, arquivos);
  const { data: id, error } = await chatDb.rpc("publicacao_criar", {
    p_user: userId, p_midias: dados.midias, p_arquivos: arquivos,
    p_destinos: dados.destinos.map((d) => ({
      rede: d.rede, conta_id: d.contaId, tipo: d.tipo, legenda: d.legenda, opcoes: d.opcoes, agendado_para: d.agendadoPara,
    })),
  });
  if (error || !id) {
    if (fila.tabelaAusente(error)) throw new Error(NAO_ATIVADO);
    if (error?.code === "23503" || /Conta não conectada/.test(error?.message ?? "")) throw new Error("Uma das contas escolhidas não está conectada. Conecte novamente em Configurações.");
    if (/Arquivo indisponível/.test(error?.message ?? "")) throw new Error("O arquivo não está mais disponível. Envie novamente.");
    console.error("publicacao_criar", error?.message);
    throw new Error("Não foi possível salvar a publicação.");
  }
  // Os que são para agora começam já; se algo falhar aqui, a rotina de cada minuto continua.
  await Promise.allSettled(dados.destinos.filter((d) => !d.agendadoPara)
    .map((d) => fila.processarPublicacoes({ userId, rede: d.rede, contaId: d.contaId }, 3)));
  return { id: String(id), agendada: dados.destinos.every((d) => d.agendadoPara) };
}

/** Uma publicação para várias contas; cada conta com formato, legenda, opções e horário próprios. */
export const salvarPublicacaoRedes = createServerFn({ method: "POST" })
  .middleware([requirePublicacoes])
  .inputValidator(validaPublicacao)
  .handler(({ data, context }) => criar(String(context.userId), data));

/** Atalho da tela atual: uma conta do Instagram por vez. */
export const salvarPostagemInstagram = createServerFn({ method: "POST" })
  .middleware([requirePublicacoes])
  .inputValidator((i: Conta & EntradaPostagem) => {
    const { igId, midias, ...resto } = i;
    return validaPublicacao({ midias, destinos: [{ ...resto, rede: "instagram", contaId: igId }] });
  })
  .handler(({ data, context }) => criar(String(context.userId), data));

/** Uma seção por conta conectada, de qualquer rede, com o limite e os totais só dela. */
export const secoesPublicacao = createServerFn({ method: "GET" })
  .middleware([requirePublicacoes])
  .handler(async ({ context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { tabelaAusente } = await import("./publicacoes-fila.server");
    const userId = String(context.userId);
    const { data: contas, error } = await chatDb.from("redes_contas").select("rede, conta_id, nome, limite_uso, limite_total, limite_horas, limite_em")
      .eq("user_id", userId).eq("ativa", true).order("rede", { ascending: true }).order("nome", { ascending: true });
    if (error) return { secoes: [], ativacaoPendente: tabelaAusente(error), falha: !tabelaAusente(error) };
    const secoes = await Promise.all(((contas ?? []) as { rede: Rede; conta_id: string; nome: string; limite_uso: number | null; limite_total: number | null; limite_horas: number | null; limite_em: string | null }[]).map(async (c) => {
      const contar = async (status: string[]) => {
        const r = await chatDb.from(DESTINOS).select("id", { count: "exact", head: true })
          .eq("user_id", userId).eq("rede", c.rede).eq("conta_id", c.conta_id).in("status", status);
        return r.count ?? 0;
      };
      const [agendadas, comProblema] = await Promise.all([contar(["agendado", "preparando", "processando", "pronto", "publicando"]), contar(["erro", "vencido"])]);
      return {
        rede: c.rede, contaId: c.conta_id, nome: c.nome, podePublicar: REDES_PUBLICACAO.includes(c.rede), agendadas, comProblema,
        limite: c.limite_total === null ? null : { uso: c.limite_uso ?? 0, total: c.limite_total, horas: c.limite_horas ?? 24, consultadoEm: c.limite_em },
      };
    }));
    return { secoes, ativacaoPendente: false, falha: false };
  });

/** Limite consultado na Meta e publicações da conta; também avança as que estão em andamento. */
export const painelPostagensInstagram = createServerFn({ method: "POST" })
  .middleware([requirePublicacoes])
  .inputValidator((i: Conta) => ({ igId: validaIg(i?.igId) }))
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const fila = await import("./publicacoes-fila.server");
    const { tokenInstagram } = await import("./publicacoes-instagram.server");
    const userId = String(context.userId);
    const limite = await tokenInstagram(userId, data.igId).then((t) => fila.consultarLimite(userId, data.igId, t)).catch(() => null);
    await fila.processarPublicacoes({ userId, rede: "instagram", contaId: data.igId }, 5).catch(() => undefined);
    const { data: linhas, error } = await chatDb.from(DESTINOS)
      .select("id, tipo, legenda, opcoes, agendado_para, status, erro, aviso, permalink, publicado_em, publicacoes(midias)")
      .eq("user_id", userId).eq("rede", "instagram").eq("conta_id", data.igId).order("agendado_para", { ascending: false }).limit(60);
    if (error) return { limite, postagens: [], ativacaoPendente: fila.tabelaAusente(error), falha: !fila.tabelaAusente(error) };
    const postagens = ((linhas ?? []) as unknown as (LinhaDestino & { publicacoes: { midias: MidiaPostagem[] } | null })[]).map((p) => ({
      id: p.id, tipo: p.tipo, legenda: p.legenda, itens: p.publicacoes?.midias.length ?? 0, colaboradores: p.opcoes.colaboradores ?? [],
      agendadoPara: p.agendado_para, status: statusParaTela(p.status, p.agendado_para), erro: p.erro, aviso: p.aviso, permalink: p.permalink, publicadoEm: p.publicado_em,
    }));
    return { limite, postagens, ativacaoPendente: false, falha: false };
  });

/** Cancela ou remove do histórico só este destino; as outras contas da mesma publicação seguem. */
export const excluirPostagemInstagram = createServerFn({ method: "POST" })
  .middleware([requirePublicacoes])
  .inputValidator(validaId)
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { excluirArquivosLiberados } = await import("./publicacoes-fila.server");
    // Até "pronto" nada foi publicado, e quem estiver processando perde a vez ao não achar a linha.
    const { data: removidas, error } = await chatDb.from(DESTINOS).delete().eq("id", data.id).eq("user_id", String(context.userId))
      .in("status", ["agendado", "preparando", "processando", "pronto", "erro", "vencido", "publicado"]).select("id");
    if (error) throw new Error("Não foi possível cancelar a publicação. Tente novamente.");
    if (!removidas?.length) throw new Error("Esta publicação já está saindo no Instagram e não pode ser cancelada.");
    await excluirArquivosLiberados().catch(() => 0);
    return { ok: true };
  });

/** Tenta de novo (ou confirma uma que passou do horário) só neste destino. */
export const repetirPostagemInstagram = createServerFn({ method: "POST" })
  .middleware([requirePublicacoes])
  .inputValidator(validaId)
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const userId = String(context.userId);
    const { data: linha } = await chatDb.from(DESTINOS).select("*").eq("id", data.id).eq("user_id", userId).in("status", ["erro", "vencido"]).maybeSingle();
    if (!linha) throw new Error("Publicação não encontrada.");
    const d = linha as unknown as LinhaDestino;
    const { data: conta } = await chatDb.from("redes_contas").select("ativa").eq("user_id", userId).eq("rede", d.rede).eq("conta_id", d.conta_id).maybeSingle();
    if (!(conta as { ativa?: boolean } | null)?.ativa) throw new Error("Esta conta não está conectada. Conecte novamente em Configurações.");
    const { data: conteudo } = await chatDb.from("publicacoes").select("midias, arquivos_liberados_em").eq("id", d.publicacao_id).eq("user_id", userId).maybeSingle();
    if (!conteudo) throw new Error("Publicação não encontrada.");
    const plano = planoRepeticao(d, conteudo as unknown as Conteudo);
    if (plano === "sem_arquivo") throw new Error(REENVIAR);
    const { data: ok } = await chatDb.from(DESTINOS).update({
      ...(plano === "aproveitar" ? { status: "pronto" } : { status: "agendado", filhos: [], container_id: null, recebido_em: null }),
      erro: null, aviso: null, avisado_em: null, tentativas: 0, proxima_em: null, agendado_para: new Date().toISOString(),
    } as never).eq("id", d.id).eq("user_id", userId).eq("status", d.status).select("id");
    if (!ok?.length) throw new Error("Publicação não encontrada.");
    return { ok: true };
  });

/** Endereço temporário para enviar um arquivo que fica guardado só até a rede receber. */
export const prepararArquivoPostagem = createServerFn({ method: "POST" })
  .middleware([requirePublicacoes])
  .inputValidator((i: { nome: string; tipo: TipoMidia }) => {
    const ext = (i?.nome ?? "").split(".").pop()?.toLowerCase() ?? "";
    const ok = i?.tipo === "IMAGE" ? ["jpg", "jpeg"].includes(ext) : i?.tipo === "VIDEO" && ["mp4", "mov"].includes(ext);
    if (!ok) throw new Error(i?.tipo === "IMAGE" ? "Envie fotos em JPEG." : "Envie vídeos em MP4 ou MOV.");
    return { ext };
  })
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { BUCKET_MIDIA, tabelaAusente } = await import("./publicacoes-fila.server");
    const userId = String(context.userId);
    const caminho = `${userId}/${PASTA}/${crypto.randomUUID()}.${data.ext}`;
    // Registrado antes do envio: se a pessoa desistir, a limpeza encontra o arquivo.
    const registro = await chatDb.from("publicacao_arquivos").insert({ caminho, user_id: userId } as never);
    if (registro.error) throw new Error(tabelaAusente(registro.error) ? NAO_ATIVADO : "Não foi possível iniciar o envio do arquivo.");
    const { data: s, error } = await supabaseAdmin.storage.from(BUCKET_MIDIA).createSignedUploadUrl(caminho);
    if (error || !s) throw new Error("Não foi possível iniciar o envio do arquivo.");
    return { caminho, token: s.token };
  });

/** Descarta um envio que não virou publicação; arquivo em uso nunca é apagado por aqui. */
export const descartarArquivoPostagem = createServerFn({ method: "POST" })
  .middleware([requirePublicacoes])
  .inputValidator((i: { caminho: string }) => ({ caminho: String(i?.caminho ?? "").slice(0, 300) }))
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { excluirArquivosLiberados } = await import("./publicacoes-fila.server");
    const { data: solto } = await chatDb.from("publicacao_arquivos").update({ liberado_em: new Date().toISOString() } as never)
      .eq("caminho", data.caminho).eq("user_id", String(context.userId)).is("publicacao_id", null).select("caminho");
    if (!solto?.length) return { ok: false };
    await excluirArquivosLiberados().catch(() => 0);
    return { ok: true };
  });

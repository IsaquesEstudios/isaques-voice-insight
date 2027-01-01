// Fila de publicações: cada destino (uma conta de uma rede) avança sozinho, sem depender dos outros.
// O banco reserva os destinos de forma justa (docs/migrations/20261223_publicacoes_redes.sql) e só quem tem a reserva grava.
import { chatDb } from "@/integrations/supabase/chat-db.server";
import {
  arquivosDisponiveis, erroDoContainer, ErroRede, esperaTentativa, MAX_TENTATIVAS, NOMES_REDE, REENVIAR, type Conteudo, type LinhaDestino,
} from "./publicacoes-regras";
import {
  enviarMidias, finalizarPublicacao, juntarCarrossel, limiteInstagram, publicarContainer, situacaoContainer, tokenInstagram,
} from "./publicacoes-instagram.server";

export const BUCKET_MIDIA = "instagram-midia";
const DESTINOS = "publicacao_destinos";
const MINUTO = 60_000;
const iso = (ms = 0) => new Date(Date.now() + ms).toISOString();
const desde = (v: string | null) => (v ? Date.now() - Date.parse(v) : 0);
const texto = (e: unknown) => (e instanceof Error && e.message ? e.message : "Falha ao publicar.").slice(0, 500);

/** As tabelas ainda não foram criadas no banco externo. */
export function tabelaAusente(erro: { code?: string } | null) {
  return Boolean(erro && ["42P01", "42883", "PGRST202", "PGRST205"].includes(erro.code ?? ""));
}

export type Campos = Partial<Omit<LinhaDestino, "id" | "user_id">>;

/** Grava só se o destino continua no mesmo ponto e com a mesma reserva; cancelado ou assumido por outro, devolve null. */
async function gravar(d: LinhaDestino, campos: Campos): Promise<LinhaDestino | null> {
  const { data, error } = await chatDb.from(DESTINOS).update(campos as never)
    .eq("id", d.id).eq("status", d.status).eq("reserva", d.reserva ?? "").select("*").maybeSingle();
  if (error) throw new Error(`gravar destino: ${error.message}`);
  return (data as unknown as LinhaDestino | null) ?? null;
}

/** Grava e encerra a vez deste destino nesta rodada. */
async function parar(d: LinhaDestino, campos: Campos): Promise<null> {
  await gravar(d, campos);
  return null;
}
const falhar = (d: LinhaDestino, erro: string) => parar(d, { status: "erro", erro, proxima_em: null });

async function lerConteudo(d: LinhaDestino): Promise<Conteudo> {
  const { data, error } = await chatDb.from("publicacoes").select("midias, arquivos_liberados_em").eq("id", d.publicacao_id).eq("user_id", d.user_id).maybeSingle();
  if (error || !data) throw new ErroRede("Não foi possível ler a publicação.", "temporario");
  return data as unknown as Conteudo;
}

async function urlPublica(userId: string, m: { caminho?: string; url?: string }) {
  if (!m.caminho) return m.url ?? "";
  if (!m.caminho.startsWith(`${userId}/`)) throw new ErroRede("Arquivo inválido.", "definitivo");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.storage.from(BUCKET_MIDIA).createSignedUrl(m.caminho, 6 * 3600);
  if (error || !data) throw new ErroRede("O arquivo enviado não está disponível. Crie a publicação novamente.", "definitivo");
  return data.signedUrl;
}

/** Consulta e guarda o limite da conta. Falha na consulta não impede a publicação: a Meta confere de novo ao publicar. */
export async function consultarLimite(userId: string, contaId: string, token: string) {
  const limite = await limiteInstagram(contaId, token).catch(() => null);
  if (limite) {
    await chatDb.from("redes_contas").update({ limite_uso: limite.uso, limite_total: limite.total, limite_horas: limite.horas, limite_em: iso() } as never)
      .eq("user_id", userId).eq("rede", "instagram").eq("conta_id", contaId);
  }
  return limite;
}

const esperarVaga = (d: LinhaDestino) => parar(d, {
  status: d.status === "publicando" ? "pronto" : d.status, proxima_em: iso(10 * MINUTO),
  aviso: "Esta conta atingiu o limite de publicações da Meta. O sistema tenta de novo a cada 10 minutos, por até 1 hora depois do horário marcado.",
});

/** Recomeça a entrega dos arquivos, se ainda houver tentativa e arquivo. */
async function reenviar(d: LinhaDestino, motivo: string): Promise<null> {
  if (d.tentativas >= MAX_TENTATIVAS) return falhar(d, motivo);
  if (!arquivosDisponiveis(await lerConteudo(d), d.opcoes)) return falhar(d, `${motivo} ${REENVIAR}`.slice(0, 500));
  return parar(d, { status: "agendado", filhos: [], container_id: null, recebido_em: null, publicando_em: null, proxima_em: iso(esperaTentativa(d.tentativas)) });
}

async function entregar(d: LinhaDestino): Promise<LinhaDestino | null> {
  const token = await tokenInstagram(d.user_id, d.conta_id);
  const conteudo = await lerConteudo(d);
  if (!arquivosDisponiveis(conteudo, d.opcoes)) return falhar(d, REENVIAR);
  // Sem vaga na conta, os arquivos nem são enviados: continuam guardados até haver espaço.
  if ((await consultarLimite(d.user_id, d.conta_id, token))?.esgotado) return esperarVaga(d);
  const atual = await gravar(d, { status: "preparando", tentativas: d.tentativas + 1, preparado_em: iso(), erro: null, aviso: null, proxima_em: null });
  if (!atual) return null;
  try {
    const capaUrl = d.opcoes.capa ? await urlPublica(d.user_id, d.opcoes.capa) : undefined;
    const midias = await Promise.all(conteudo.midias.map(async (midia) => ({ midia, url: await urlPublica(d.user_id, midia) })));
    const ids = await enviarMidias(atual, midias, capaUrl, token);
    return await gravar(atual, { status: "processando", ...(d.tipo === "CARROSSEL" ? { filhos: ids } : { container_id: ids[0] ?? null }) });
  } catch (e) {
    // Nada foi publicado nesta etapa: repetir é seguro.
    if (e instanceof ErroRede && e.tipo !== "definitivo") return reenviar(atual, texto(e));
    return falhar(atual, texto(e));
  }
}

async function acompanhar(d: LinhaDestino): Promise<LinhaDestino | null> {
  const token = await tokenInstagram(d.user_id, d.conta_id);
  const estados = await Promise.all((d.container_id ? [d.container_id] : d.filhos).map((id) => situacaoContainer(id, token)));
  const ruim = estados.find((s) => s.codigo === "ERROR");
  if (ruim) {
    const erro = erroDoContainer(ruim.detalhe);
    return erro.tipo === "temporario" ? reenviar(d, texto(erro)) : falhar(d, texto(erro));
  }
  if (estados.some((s) => s.codigo === "EXPIRED")) return reenviar(d, "O Instagram demorou demais para processar a mídia.");
  if (!estados.length || estados.some((s) => s.codigo !== "FINISHED")) {
    if (desde(d.preparado_em) > 3 * 60 * MINUTO) return falhar(d, "O Instagram demorou demais para processar a mídia.");
    return parar(d, { proxima_em: iso(15_000) });
  }
  if (!d.container_id) return gravar(d, { container_id: await juntarCarrossel(d, token) });
  // Tudo processado do lado da Meta: o banco libera os arquivos para exclusão.
  return gravar(d, { status: "pronto", recebido_em: iso(), proxima_em: null });
}

async function concluir(d: LinhaDestino, mediaId: string | null, token: string): Promise<null> {
  // Grava primeiro que saiu; comentário e link vêm depois e não podem provocar outra publicação.
  const feito = await gravar(d, {
    status: "publicado", media_id: mediaId, publicado_em: iso(), erro: null, proxima_em: null,
    aviso: mediaId ? null : "Publicado. O Instagram não devolveu o link, e as opções de comentário não foram aplicadas.",
  });
  if (feito && mediaId) await gravar(feito, await finalizarPublicacao(feito, mediaId, token));
  return null;
}

async function publicar(d: LinhaDestino): Promise<LinhaDestino | null> {
  if (Date.parse(d.agendado_para) > Date.now()) return null;
  const token = await tokenInstagram(d.user_id, d.conta_id);
  // Confere antes: numa repetição, a publicação pode já ter saído.
  const s = await situacaoContainer(d.container_id ?? "", token);
  if (s.codigo === "PUBLISHED") return concluir(d, null, token);
  if (s.codigo === "EXPIRED") return reenviar(d, "O envio ao Instagram expirou antes de publicar.");
  if (s.codigo === "ERROR") return falhar(d, texto(erroDoContainer(s.detalhe)));
  if (s.codigo !== "FINISHED") return parar(d, { proxima_em: iso(15_000) });
  const atual = await gravar(d, { status: "publicando", publicando_em: iso(), aviso: null });
  if (!atual) return null;
  try {
    return await concluir(atual, await publicarContainer(atual, token), token);
  } catch (e) {
    if (!(e instanceof ErroRede)) throw e;
    if (e.tipo === "limite") return esperarVaga(atual);
    // Pode ter saído mesmo assim: só decide depois de perguntar à Meta.
    if (e.tipo === "sem_resposta" || e.tipo === "temporario") return parar(atual, { proxima_em: iso(2 * MINUTO) });
    return falhar(atual, texto(e));
  }
}

async function confirmar(d: LinhaDestino): Promise<LinhaDestino | null> {
  if (desde(d.publicando_em) < 90_000) return parar(d, { proxima_em: iso(2 * MINUTO) });
  const token = await tokenInstagram(d.user_id, d.conta_id);
  const s = await situacaoContainer(d.container_id ?? "", token);
  if (s.codigo === "PUBLISHED") return concluir(d, null, token);
  if (s.codigo === "ERROR") return falhar(d, texto(erroDoContainer(s.detalhe)));
  if (s.codigo === "EXPIRED") return reenviar(d, "O envio ao Instagram expirou antes de publicar.");
  if (s.codigo === "FINISHED") {
    // A Meta afirma que ainda não publicou.
    if (d.tentativas >= MAX_TENTATIVAS + 2) return falhar(d, "O Instagram não concluiu a publicação depois de várias tentativas.");
    return parar(d, { status: "pronto", tentativas: d.tentativas + 1, proxima_em: null });
  }
  if (desde(d.publicando_em) > 15 * MINUTO) return falhar(d, "Não foi possível confirmar a publicação. Confira no Instagram se ela já saiu antes de tentar de novo.");
  return parar(d, { proxima_em: iso(MINUTO) });
}

async function passo(d: LinhaDestino): Promise<LinhaDestino | null> {
  if (d.rede === "youtube" || d.rede === "google_negocio") {
    const { passoNegocio, passoYoutube } = await import("./publicacoes-google.server");
    return (d.rede === "youtube" ? passoYoutube : passoNegocio)(d, { gravar, parar, falhar, reenviar, lerConteudo, urlPublica });
  }
  if (d.rede !== "instagram") return falhar(d, "Ainda não é possível publicar nesta rede.");
  switch (d.status) {
    case "agendado": return entregar(d);
    // Reservado neste ponto: a execução anterior parou no meio, antes de publicar qualquer coisa.
    case "preparando": return reenviar(d, "O envio dos arquivos foi interrompido.");
    case "processando": return acompanhar(d);
    case "pronto": return publicar(d);
    case "publicando": return confirmar(d);
    default: return null;
  }
}

/** Avança um destino até onde der nesta rodada e devolve a reserva. */
export async function avancarDestino(inicial: LinhaDestino): Promise<void> {
  let atual: LinhaDestino | null = inicial;
  let ultimo = inicial;
  try {
    for (let i = 0; atual && i < 6; i++) { ultimo = atual; atual = await passo(atual); }
  } catch (e) {
    // Falha de consulta: não muda o andamento, só espera. Erro definitivo encerra, menos quando pode já ter publicado.
    const definitivo = e instanceof ErroRede && e.tipo === "definitivo";
    if (!(e instanceof ErroRede)) console.error("publicacao", ultimo.id, texto(e));
    const naoConfirmado = ultimo.status === "publicando" && desde(ultimo.publicando_em) > 60 * MINUTO;
    if (naoConfirmado) await falhar(ultimo, `Não foi possível confirmar a publicação. Confira no ${NOMES_REDE[ultimo.rede]} se ela já saiu antes de tentar de novo.`).catch(() => undefined);
    else if (definitivo && ultimo.status !== "publicando") await falhar(ultimo, texto(e)).catch(() => undefined);
    else await parar(ultimo, { proxima_em: iso(2 * MINUTO) }).catch(() => undefined);
  }
  await chatDb.from(DESTINOS).update({ reserva: null, reservado_ate: null } as never).eq("id", inicial.id).eq("reserva", inicial.reserva ?? "");
}

/** Rotina de cada minuto: vários grupos seguidos, até esvaziar a fila, o teto ou o tempo; o resto sai no minuto seguinte. */
export async function rodadaPublicacoes({ grupo = 20, teto = 60, tempoMs = 40_000 } = {}) {
  const inicio = Date.now();
  let publicacoes = 0, arquivosExcluidos = 0;
  // Cada rede tem a própria vez. O YouTube fica de fora: um vídeo grande não pode atrasar as outras.
  await Promise.all((["instagram", "google_negocio"] as const).map(async (rede) => {
    for (let feitas = 0; feitas < teto && Date.now() - inicio < tempoMs;) {
      const r = await processarPublicacoes({ rede }, Math.min(grupo, teto - feitas));
      feitas += r.publicacoes; publicacoes += r.publicacoes; arquivosExcluidos += r.arquivosExcluidos;
      if (!r.publicacoes) break;
    }
  }));
  return { publicacoes, arquivosExcluidos };
}

/** Vídeos do YouTube, um por vez. O que não couber no tempo continua da parte confirmada no minuto seguinte. */
export async function rodadaYoutube(tempoMs = 20_000) {
  const inicio = Date.now();
  while (Date.now() - inicio < tempoMs && (await processarPublicacoes({ rede: "youtube" }, 1)).publicacoes) { /* próximo vídeo */ }
}

/** Apaga do armazenamento o que as redes já receberam e o que foi abandonado; o que falhar volta na próxima rodada. */
export async function excluirArquivosLiberados(limite = 100) {
  const { data, error } = await chatDb.rpc("publicacao_arquivos_para_excluir", { p_limite: limite });
  if (error) {
    if (!tabelaAusente(error)) console.error("publicacao_arquivos_para_excluir", error.message);
    return 0;
  }
  const caminhos = ((data ?? []) as unknown[]).map(String);
  if (!caminhos.length) return 0;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const r = await supabaseAdmin.storage.from(BUCKET_MIDIA).remove(caminhos);
  if (r.error) { console.error("excluir arquivos de publicacao", r.error.message); return 0; }
  const apagadas = await chatDb.from("publicacao_arquivos").delete().in("caminho", caminhos);
  if (apagadas.error) console.error("baixa de arquivos de publicacao", apagadas.error.message);
  return caminhos.length;
}

/** Destinos na hora, de um cliente e conta (tela aberta) ou de todos (rotina de cada minuto). */
export async function processarPublicacoes(filtro?: { userId?: string; rede: string; contaId?: string }, limite = 12) {
  const { data, error } = await chatDb.rpc("publicacoes_reservar", {
    p_user: filtro?.userId ?? null, p_rede: filtro?.rede ?? null, p_conta: filtro?.contaId ?? null, p_limite: limite,
  });
  if (error) {
    if (!tabelaAusente(error)) console.error("publicacoes_reservar", error.message);
    return { publicacoes: 0, arquivosExcluidos: 0 };
  }
  const { automacaoLiberada } = await import("./acesso.server");
  const linhas = (data ?? []) as unknown as LinhaDestino[];
  await Promise.allSettled(linhas.map(async (d) => {
    // Sem assinatura nem cortesia: sai da frente dos outros clientes e não publica.
    if (!(await automacaoLiberada(d.user_id))) {
      return parar(d, { proxima_em: iso(10 * MINUTO), reserva: null, reservado_ate: null });
    }
    return avancarDestino(d);
  }));
  return { publicacoes: linhas.length, arquivosExcluidos: await excluirArquivosLiberados().catch(() => 0) };
}

/** Avisa o dono por e-mail, uma vez por falha. */
export async function avisarFalhas(limite = 20) {
  const { data, error } = await chatDb.from(DESTINOS).select("id, user_id, rede, conta_id, agendado_para, erro, atualizado_em")
    .in("status", ["erro", "vencido"]).is("avisado_em", null).order("atualizado_em", { ascending: true }).limit(limite);
  if (error || !data?.length) return 0;
  const { enviarFalhaPublicacao } = await import("./publicacoes-email.server");
  let enviados = 0;
  for (const d of data as unknown as LinhaDestino[]) {
    // Marca antes de enviar: duas rodadas juntas não mandam o mesmo aviso.
    const { data: minha } = await chatDb.from(DESTINOS).update({ avisado_em: iso() } as never).eq("id", d.id).is("avisado_em", null).select("id");
    if (!minha?.length) continue;
    const { data: conta } = await chatDb.from("redes_contas").select("nome").eq("user_id", d.user_id).eq("rede", d.rede).eq("conta_id", d.conta_id).maybeSingle();
    if (await enviarFalhaPublicacao(d, String((conta as { nome?: string } | null)?.nome ?? ""))) enviados++;
  }
  return enviados;
}

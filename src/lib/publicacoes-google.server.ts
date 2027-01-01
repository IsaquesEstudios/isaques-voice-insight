// Envio das publicações ao YouTube e ao Google Meu Negócio, um passo por vez, dentro da fila.
import type { Campos } from "./publicacoes-fila.server";
import { corpoNegocio } from "./publicacoes-google";
import { arquivosDisponiveis, ErroRede, MAX_TENTATIVAS, REENVIAR, type Conteudo, type LinhaDestino } from "./publicacoes-regras";
import { API_V4, empresaConectada } from "./google-negocio.server";
import { chamarGoogle, tokenRedeGoogle } from "./redes-google-conexao.server";
import { erroGoogle, type CorpoErroGoogle } from "./redes-google-regras";

/** O que a fila empresta: gravação com reserva, leitura do conteúdo e endereço do arquivo. */
export type Ferramentas = {
  gravar: (d: LinhaDestino, c: Campos) => Promise<LinhaDestino | null>;
  parar: (d: LinhaDestino, c: Campos) => Promise<null>;
  falhar: (d: LinhaDestino, erro: string) => Promise<null>;
  reenviar: (d: LinhaDestino, motivo: string) => Promise<null>;
  lerConteudo: (d: LinhaDestino) => Promise<Conteudo>;
  urlPublica: (userId: string, m: { caminho?: string; url?: string }) => Promise<string>;
};
type Passo = Promise<LinhaDestino | null>;

const MINUTO = 60_000;
const PARTE = 8 * 1024 * 1024;
const TEMPO_RODADA = 20_000;
const iso = (ms = 0) => new Date(Date.now() + ms).toISOString();
const desde = (v: string | null) => (v ? Date.now() - Date.parse(v) : 0);
const esperarHora = (d: LinhaDestino) => Date.parse(d.agendado_para) > Date.now();
const CONFIRA = (rede: string) => `Não foi possível confirmar a publicação. Confira no ${rede} se ela já saiu antes de tentar de novo.`;

/** A rede não tem como dizer se saiu. Solta a marca: se a pessoa conferir e insistir, aí sim cria outra. */
const naoConfirmada = (d: LinhaDestino, rede: string, f: Ferramentas) => f.parar(d, { status: "erro", erro: CONFIRA(rede), container_id: null, publicando_em: null, proxima_em: null });
const recusada = (d: LinhaDestino, erro: string, f: Ferramentas) => f.parar(d, { status: "erro", erro, container_id: null, publicando_em: null, proxima_em: null });

// --- YouTube ---------------------------------------------------------------
async function lerFaixa(url: string, inicio: number, fim: number) {
  const r = await fetch(url, { headers: { Range: `bytes=${inicio}-${fim}` }, signal: AbortSignal.timeout(60_000) }).catch(() => null);
  const total = Number(/\/(\d+)$/.exec(r?.headers.get("content-range") ?? "")?.[1] ?? 0);
  if (r?.status !== 206 || !total) { await r?.body?.cancel(); throw new ErroRede("Não foi possível ler o arquivo do vídeo.", "temporario"); }
  const partes = new Uint8Array(await r.arrayBuffer());
  if (partes.length !== Math.min(fim, total - 1) - inicio + 1) throw new ErroRede("O arquivo do vídeo veio incompleto.", "temporario");
  return { partes, total };
}

type Sessao = { situacao: "pronto"; videoId: string } | { situacao: "continua"; recebidos: number } | { situacao: "vencida" };
/** Sem conteúdo, só pergunta até onde o YouTube recebeu. */
async function falarComSessao(sessao: string, token: string, faixa: string, corpo?: Uint8Array): Promise<Sessao> {
  let r: Response;
  try {
    r = await fetch(sessao, {
      method: "PUT", redirect: "manual", signal: AbortSignal.timeout(90_000),
      headers: { Authorization: `Bearer ${token}`, "Content-Range": faixa, ...(corpo ? { "Content-Type": "video/*" } : {}) }, body: (corpo ?? new Uint8Array()) as unknown as BodyInit,
    });
  } catch { throw new ErroRede("O YouTube não respondeu.", "sem_resposta"); }
  if (r.status === 308) return { situacao: "continua", recebidos: Number(/-(\d+)$/.exec(r.headers.get("range") ?? "")?.[1] ?? -1) + 1 };
  const j = (await r.json().catch(() => null)) as ({ id?: string } & CorpoErroGoogle) | null;
  if (r.ok && j?.id) return { situacao: "pronto", videoId: j.id };
  if (r.status === 404 || r.status === 410) return { situacao: "vencida" };
  throw r.ok ? new ErroRede("O YouTube não devolveu o vídeo.", "sem_resposta") : erroGoogle("youtube", j, r.status);
}

const concluirVideo = (d: LinhaDestino, id: string, f: Ferramentas) => f.parar(d, {
  status: "publicado", media_id: id, permalink: `https://youtu.be/${id}`, publicado_em: iso(), recebido_em: iso(), erro: null, aviso: null, proxima_em: null,
});

async function abrirSessao(d: LinhaDestino, f: Ferramentas): Passo {
  if (esperarHora(d)) return f.parar(d, { proxima_em: d.agendado_para });
  const conteudo = await f.lerConteudo(d), o = d.opcoes.youtube;
  if (!arquivosDisponiveis(conteudo, d.opcoes)) return f.falhar(d, REENVIAR);
  if (!conteudo.midias[0] || !o) return f.falhar(d, "Publicação incompleta. Crie novamente.");
  const { token } = await tokenRedeGoogle(d.user_id, "youtube");
  const atual = await f.gravar(d, { status: "preparando", tentativas: d.tentativas + 1, preparado_em: iso(), erro: null, aviso: null, proxima_em: null });
  if (!atual) return null;
  try {
    const { total } = await lerFaixa(await f.urlPublica(d.user_id, conteudo.midias[0]), 0, 0);
    const r = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
      method: "POST", signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Length": String(total), "X-Upload-Content-Type": "video/*" },
      body: JSON.stringify({ snippet: { title: o.titulo, description: d.legenda, categoryId: "22" }, status: { privacyStatus: o.visibilidade, selfDeclaredMadeForKids: o.infantil } }),
    }).catch(() => { throw new ErroRede("O YouTube não respondeu.", "temporario"); });
    if (!r.ok) throw erroGoogle("youtube", (await r.json().catch(() => null)) as CorpoErroGoogle | null, r.status);
    const sessao = r.headers.get("location") ?? "";
    // O código de acesso só pode ir para o próprio Google.
    if (!/^https:\/\/[\w.-]+\.googleapis\.com\//.test(sessao)) throw new ErroRede("O YouTube não abriu o envio.", "temporario");
    return await f.gravar(atual, { status: "processando", container_id: sessao });
  } catch (e) {
    // Sem nenhum conteúdo enviado, nenhum vídeo existe: repetir é seguro.
    const erro = e instanceof ErroRede ? e : new ErroRede("Falha ao iniciar o envio.", "temporario");
    return erro.tipo === "temporario" ? f.reenviar(atual, erro.message) : f.falhar(atual, erro.message);
  }
}

// Um envio por vez em cada servidor: cada parte ocupa memória, e a fila chama vários destinos juntos.
// Tem validade: se o servidor cortar a execução no meio, a vez é liberada sozinha.
let ocupadoAte = 0;
async function enviarPartes(d: LinhaDestino, f: Ferramentas): Passo {
  if (desde(d.preparado_em) > 6 * 60 * MINUTO) return f.falhar(d, d.status === "publicando" ? CONFIRA("YouTube") : "O envio ao YouTube demorou demais. Tente novamente.");
  if (Date.now() < ocupadoAte) return f.parar(d, { proxima_em: iso(20_000) });
  ocupadoAte = Date.now() + 4 * MINUTO;
  let atual = d;
  try {
    const inicio = Date.now(), { token } = await tokenRedeGoogle(d.user_id, "youtube");
    const midia = (await f.lerConteudo(d)).midias[0];
    if (!midia) return f.falhar(d, REENVIAR);
    const url = await f.urlPublica(d.user_id, midia), { total } = await lerFaixa(url, 0, 0);
    let s = await falarComSessao(d.container_id ?? "", token, `bytes */${total}`);
    for (;;) {
      if (s.situacao === "pronto") return await concluirVideo(atual, s.videoId, f);
      if (s.situacao === "vencida") return atual.status === "publicando" ? await naoConfirmada(atual, "YouTube", f) : await f.reenviar(atual, "O envio ao YouTube expirou.");
      if (Date.now() - inicio > TEMPO_RODADA) return await f.parar(atual, { status: "processando", proxima_em: null });
      const de = s.recebidos, ate = Math.min(de + PARTE, total) - 1;
      const { partes } = await lerFaixa(url, de, ate);
      if (ate === total - 1 && atual.status !== "publicando") {
        // A última parte cria o vídeo. Daqui em diante, só repete depois de perguntar ao YouTube.
        const g = await f.gravar(atual, { status: "publicando", publicando_em: iso() });
        if (!g) return null;
        atual = g;
      }
      s = await falarComSessao(d.container_id ?? "", token, `bytes ${de}-${ate}/${total}`, partes);
      if (s.situacao === "continua" && s.recebidos <= de) throw new ErroRede("O YouTube não recebeu a parte enviada.", "temporario");
    }
  } catch (e) {
    const erro = e instanceof ErroRede ? e : new ErroRede("Falha ao enviar o vídeo.", "temporario");
    if (erro.tipo === "definitivo" || erro.tipo === "limite") return await f.falhar(atual, atual.status === "publicando" ? `${erro.message} ${CONFIRA("YouTube")}` : erro.message);
    return await f.parar(atual, { proxima_em: iso(MINUTO) });
  } finally { ocupadoAte = 0; }
}

export async function passoYoutube(d: LinhaDestino, f: Ferramentas): Passo {
  switch (d.status) {
    case "agendado": return abrirSessao(d, f);
    case "preparando": return f.reenviar(d, "O envio do vídeo foi interrompido.");
    case "processando":
    case "publicando": return enviarPartes(d, f);
    default: return null;
  }
}

// --- Google Meu Negócio ------------------------------------------------------
type Postagem = { name: string; summary?: string; createTime?: string; state?: string; searchUrl?: string };
async function registrar(d: LinhaDestino, p: Postagem, f: Ferramentas): Passo {
  if (p.state === "REJECTED") return recusada(d, "O Google recusou esta publicação por não seguir as regras dele. Revise o texto e a foto.", f);
  // Enquanto o Google analisa, a foto continua guardada: ele ainda pode precisar buscá-la.
  if (p.state === "PROCESSING" && desde(d.publicando_em) < 30 * MINUTO) return f.parar(d, { container_id: p.name, proxima_em: iso(MINUTO) });
  return f.parar(d, {
    status: "publicado", media_id: p.name, container_id: p.name, permalink: p.searchUrl ?? null, publicado_em: iso(), recebido_em: iso(), erro: null, proxima_em: null,
    aviso: p.state === "PROCESSING" ? "O Google ainda está analisando esta publicação." : null,
  });
}

async function criarPostagem(d: LinhaDestino, f: Ferramentas): Passo {
  if (esperarHora(d)) return f.parar(d, { proxima_em: d.agendado_para });
  const conteudo = await f.lerConteudo(d);
  if (!arquivosDisponiveis(conteudo, d.opcoes)) return f.falhar(d, REENVIAR);
  const { token, caminho } = await empresaConectada(d.user_id);
  const foto = conteudo.midias[0] ? await f.urlPublica(d.user_id, conteudo.midias[0]) : undefined;
  const atual = await f.gravar(d, { status: "publicando", publicando_em: iso(), tentativas: d.tentativas + 1, erro: null, aviso: null, proxima_em: null });
  if (!atual) return null;
  try {
    return await registrar(atual, await chamarGoogle<Postagem>("google_negocio", token, `${API_V4}/${caminho}/localPosts`, { method: "POST", corpo: corpoNegocio(d, foto) }), f);
  } catch (e) {
    if (e instanceof ErroRede && e.nadaCriado) return f.reenviar(atual, e.message);
    if (!(e instanceof ErroRede) || e.tipo === "sem_resposta" || e.tipo === "temporario") return f.parar(atual, { proxima_em: iso(MINUTO) });
    return recusada(atual, e.message, f);
  }
}

async function confirmarPostagem(d: LinhaDestino, f: Ferramentas): Passo {
  const { token, caminho } = await empresaConectada(d.user_id);
  if (d.container_id) return registrar(d, await chamarGoogle<Postagem>("google_negocio", token, `${API_V4}/${d.container_id}`), f);
  const r = await chamarGoogle<{ localPosts?: Postagem[] }>("google_negocio", token, `${API_V4}/${caminho}/localPosts?pageSize=20`);
  const desdeQuando = Date.parse(d.publicando_em ?? "") - MINUTO;
  const achada = (r.localPosts ?? []).find((p) => (p.summary ?? "").trim() === d.legenda && Date.parse(p.createTime ?? "") >= desdeQuando);
  if (achada) return registrar(d, achada, f);
  return desde(d.publicando_em) > 3 * MINUTO ? naoConfirmada(d, "Google", f) : f.parar(d, { proxima_em: iso(MINUTO) });
}

export async function passoNegocio(d: LinhaDestino, f: Ferramentas): Passo {
  if (d.status === "agendado") return criarPostagem(d, f);
  if (d.status === "publicando") return confirmarPostagem(d, f);
  return null;
}

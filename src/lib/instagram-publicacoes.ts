// Regras de publicação no Instagram, conforme os limites publicados pela Meta para a API de conteúdo.
// Módulo puro: usado pela tela, pelo servidor e pelos testes.

export const LIMITES_POSTAGEM = {
  legenda: 2200,
  hashtags: 30,
  mencoes: 20,
  colaboradores: 3,
  marcacoes: 20,
  carrosselMin: 2,
  carrosselMax: 20,
  textoAlternativo: 1000,
  primeiroComentario: 2200,
  nomeAudio: 100,
  imagemBytes: 8 * 1024 * 1024,
  // A Meta aceita vídeos maiores, mas o envio pelo painel é limitado a 100 MB por arquivo.
  videoBytes: 100 * 1024 * 1024,
} as const;

export type TipoPostagem = "FOTO" | "CARROSSEL" | "REELS" | "STORY";
export type TipoMidia = "IMAGE" | "VIDEO";
export type MidiaPostagem = { tipo: TipoMidia; caminho?: string; url?: string; alt?: string };
export type OpcoesPostagem = {
  colaboradores?: string[];
  marcacoes?: string[];
  localId?: string;
  capa?: { caminho?: string; url?: string };
  capaSegundos?: number;
  compartilharNoFeed?: boolean;
  nomeAudio?: string;
  teste?: "MANUAL" | "SS_PERFORMANCE";
  geradoPorIa?: boolean;
  primeiroComentario?: string;
  comentariosDesativados?: boolean;
};
export type EntradaPostagem = {
  tipo: TipoPostagem;
  legenda: string;
  midias: MidiaPostagem[];
  opcoes: OpcoesPostagem;
  /** ISO da data agendada; null publica agora. */
  agendadoPara: string | null;
};

export const NOMES_TIPO: Record<TipoPostagem, string> = {
  FOTO: "Foto",
  CARROSSEL: "Carrossel",
  REELS: "Reels",
  STORY: "Story",
};

/** O que cada formato aceita, segundo a Meta. */
export const RECURSOS: Record<TipoPostagem, {
  legenda: boolean; colaboradores: boolean; marcacoes: boolean; local: boolean; alt: boolean; comentarios: boolean; ia: boolean;
}> = {
  FOTO: { legenda: true, colaboradores: true, marcacoes: true, local: true, alt: true, comentarios: true, ia: true },
  CARROSSEL: { legenda: true, colaboradores: true, marcacoes: false, local: true, alt: true, comentarios: true, ia: true },
  REELS: { legenda: true, colaboradores: true, marcacoes: true, local: true, alt: false, comentarios: true, ia: true },
  STORY: { legenda: false, colaboradores: false, marcacoes: true, local: false, alt: false, comentarios: false, ia: false },
};

const USUARIO = /^[a-z0-9._]{1,30}$/;

/** Aceita "@nome, outro nome2" e devolve os nomes de usuário sem repetição. */
export function lerUsuarios(texto: string | readonly string[] | undefined): string[] {
  const partes = typeof texto === "string" ? texto.split(/[\s,;]+/) : [...(texto ?? [])];
  const nomes = partes.map((p) => String(p).trim().replace(/^@/, "").toLowerCase()).filter(Boolean);
  for (const n of nomes) if (!USUARIO.test(n)) throw new Error(`"${n}" não é um nome de usuário válido do Instagram.`);
  return [...new Set(nomes)];
}

export function contarLegenda(legenda: string) {
  return {
    caracteres: legenda.length,
    hashtags: (legenda.match(/#[\p{L}\p{N}_]+/gu) ?? []).length,
    mencoes: (legenda.match(/@[A-Za-z0-9._]+/g) ?? []).length,
  };
}

function midiaValida(m: MidiaPostagem): MidiaPostagem {
  if (m?.tipo !== "IMAGE" && m?.tipo !== "VIDEO") throw new Error("Arquivo de mídia inválido.");
  const url = (m.url ?? "").trim();
  if (!m.caminho && !/^https:\/\/\S+$/i.test(url)) throw new Error("Informe um link público começando com https://.");
  const alt = (m.alt ?? "").trim();
  if (alt.length > LIMITES_POSTAGEM.textoAlternativo) throw new Error("O texto alternativo pode ter até 1000 caracteres.");
  return { tipo: m.tipo, ...(m.caminho ? { caminho: m.caminho } : { url }), ...(alt && m.tipo === "IMAGE" ? { alt } : {}) };
}

/** Confere a publicação contra os limites da Meta e descarta o que o formato não aceita. */
export function normalizarPostagem(entrada: EntradaPostagem, agora: Date = new Date()): EntradaPostagem {
  const tipo = entrada?.tipo;
  if (!(tipo in NOMES_TIPO)) throw new Error("Tipo de publicação inválido.");
  const rec = RECURSOS[tipo];
  const midias = (entrada.midias ?? []).map(midiaValida);
  const L = LIMITES_POSTAGEM;

  if (tipo === "CARROSSEL") {
    if (midias.length < L.carrosselMin) throw new Error("O carrossel precisa de pelo menos 2 fotos ou vídeos.");
    if (midias.length > L.carrosselMax) throw new Error("O carrossel aceita no máximo 20 fotos ou vídeos.");
  } else {
    if (midias.length !== 1) throw new Error("Escolha um único arquivo para este tipo de publicação.");
    if (tipo === "FOTO" && midias[0]?.tipo !== "IMAGE") throw new Error("A foto precisa ser uma imagem em JPEG.");
    if (tipo === "REELS" && midias[0]?.tipo !== "VIDEO") throw new Error("O Reels precisa ser um vídeo em MP4 ou MOV.");
  }

  const legenda = rec.legenda ? (entrada.legenda ?? "").trim() : "";
  const c = contarLegenda(legenda);
  if (c.caracteres > L.legenda) throw new Error("A legenda pode ter até 2200 caracteres.");
  if (c.hashtags > L.hashtags) throw new Error("A legenda pode ter até 30 hashtags.");
  if (c.mencoes > L.mencoes) throw new Error("A legenda pode ter até 20 menções com @.");

  const o = entrada.opcoes ?? {};
  const opcoes: OpcoesPostagem = {};
  const colaboradores = rec.colaboradores ? lerUsuarios(o.colaboradores) : [];
  if (colaboradores.length > L.colaboradores) throw new Error("É possível convidar até 3 colaboradores por publicação.");
  if (colaboradores.length) opcoes.colaboradores = colaboradores;
  const marcacoes = rec.marcacoes ? lerUsuarios(o.marcacoes) : [];
  if (marcacoes.length > L.marcacoes) throw new Error("É possível marcar até 20 pessoas por publicação.");
  if (marcacoes.length) opcoes.marcacoes = marcacoes;
  const localId = rec.local ? (o.localId ?? "").trim() : "";
  if (localId && !/^\d{3,25}$/.test(localId)) throw new Error("O local deve ser o número (ID) da Página do Facebook do local.");
  if (localId) opcoes.localId = localId;

  if (tipo === "REELS") {
    const capa = o.capa;
    if (capa?.caminho) opcoes.capa = { caminho: capa.caminho };
    else if (capa?.url) {
      if (!/^https:\/\/\S+$/i.test(capa.url.trim())) throw new Error("O link da capa precisa começar com https://.");
      opcoes.capa = { url: capa.url.trim() };
    }
    if (typeof o.capaSegundos === "number" && Number.isFinite(o.capaSegundos) && o.capaSegundos > 0) {
      opcoes.capaSegundos = Math.min(o.capaSegundos, 900);
    }
    opcoes.compartilharNoFeed = o.compartilharNoFeed !== false;
    const nomeAudio = (o.nomeAudio ?? "").trim();
    if (nomeAudio.length > L.nomeAudio) throw new Error("O nome do áudio pode ter até 100 caracteres.");
    if (nomeAudio) opcoes.nomeAudio = nomeAudio;
    if (o.teste === "MANUAL" || o.teste === "SS_PERFORMANCE") opcoes.teste = o.teste;
  }
  if (rec.ia && o.geradoPorIa) opcoes.geradoPorIa = true;
  if (rec.comentarios) {
    const primeiro = (o.primeiroComentario ?? "").trim();
    if (primeiro.length > L.primeiroComentario) throw new Error("O primeiro comentário pode ter até 2200 caracteres.");
    if (primeiro) opcoes.primeiroComentario = primeiro;
    if (o.comentariosDesativados) opcoes.comentariosDesativados = true;
  }

  let agendadoPara: string | null = null;
  if (entrada.agendadoPara) {
    const quando = new Date(entrada.agendadoPara);
    if (Number.isNaN(quando.getTime())) throw new Error("Data de agendamento inválida.");
    if (quando.getTime() <= agora.getTime()) throw new Error("Escolha um horário no futuro para agendar.");
    agendadoPara = quando.toISOString();
  }
  return { tipo, legenda, midias, opcoes, agendadoPara };
}

type Corpo = Record<string, unknown>;

/** Corpo do pedido à Meta para uma mídia: a publicação inteira (foto, Reels, Story) ou um item do carrossel. */
export function corpoMidia(p: Pick<EntradaPostagem, "tipo" | "legenda" | "opcoes">, m: MidiaPostagem, url: string, capaUrl?: string): Corpo {
  const o = p.opcoes;
  const corpo: Corpo = m.tipo === "IMAGE" ? { image_url: url } : { video_url: url };
  if (m.tipo === "IMAGE" && m.alt && p.tipo !== "STORY") corpo["alt_text"] = m.alt;
  if (p.tipo === "CARROSSEL") {
    corpo["is_carousel_item"] = true;
    if (m.tipo === "VIDEO") corpo["media_type"] = "VIDEO";
    return corpo;
  }
  if (p.tipo === "STORY") corpo["media_type"] = "STORIES";
  if (p.tipo === "REELS") {
    corpo["media_type"] = "REELS";
    corpo["share_to_feed"] = o.compartilharNoFeed !== false;
    if (capaUrl) corpo["cover_url"] = capaUrl;
    else if (o.capaSegundos) corpo["thumb_offset"] = Math.round(o.capaSegundos * 1000);
    if (o.nomeAudio) corpo["audio_name"] = o.nomeAudio;
    if (o.teste) corpo["trial_params"] = { graduation_strategy: o.teste };
  }
  if (o.marcacoes?.length) {
    // Em fotos a Meta exige a posição da marcação; usamos o centro da imagem.
    corpo["user_tags"] = o.marcacoes.map((username) => (p.tipo === "FOTO" ? { username, x: 0.5, y: 0.5 } : { username }));
  }
  return { ...corpo, ...corpoComum(p) };
}

function corpoComum(p: Pick<EntradaPostagem, "tipo" | "legenda" | "opcoes">): Corpo {
  const corpo: Corpo = {};
  if (p.legenda) corpo["caption"] = p.legenda;
  if (p.opcoes.colaboradores?.length) corpo["collaborators"] = p.opcoes.colaboradores;
  if (p.opcoes.localId) corpo["location_id"] = p.opcoes.localId;
  if (p.opcoes.geradoPorIa) corpo["is_ai_generated"] = true;
  return corpo;
}

/** Corpo do contêiner que reúne os itens já enviados de um carrossel. */
export function corpoCarrossel(p: Pick<EntradaPostagem, "tipo" | "legenda" | "opcoes">, filhos: string[]): Corpo {
  return { media_type: "CAROUSEL", children: filhos.join(","), ...corpoComum(p) };
}

/** Resumo do limite consultado na Meta para a conta. */
export function situacaoLimite(uso: number, total: number) {
  const restantes = Math.max(0, total - uso);
  return { uso, total, restantes, esgotado: restantes === 0, percentual: total > 0 ? Math.min(100, Math.round((uso / total) * 100)) : 0 };
}

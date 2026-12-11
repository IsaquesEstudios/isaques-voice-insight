import { descreverMensagemGraph, CAMPOS_MENSAGEM_COMPLETOS, CAMPOS_MENSAGEM_BASICOS, type MensagemGraphDirect } from "./instagram-eventos";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";
import { correspondeDirect, type FiltroDirect } from "./instagram-direct-regras";
import { avisoLimiteInstagram, planejarConexoes } from "./instagram-contas";
import { LIMITE_INSTAGRAM } from "./planos";

const GRAPH = "https://graph.facebook.com/v26.0";
// Identificador público da configuração de Login Unificado criada no aplicativo da Meta.
const CONFIG_LOGIN_UNIFICADO = "2270778740529998";
// Cache apenas de capacidade: não guarda mensagens nem credenciais.
const camposDirect = new Map<string, { campos: string; ate: number }>();

async function graph<T>(path: string, token: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${GRAPH}${path}${sep}access_token=${encodeURIComponent(token)}`, {
    method: init?.method ?? "GET",
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; error_subcode?: number } };
  if (!res.ok || json.error) {
    const sub = json.error?.error_subcode ? ` [${json.error.error_subcode}]` : "";
    throw new Error((json.error?.message ?? "Falha ao falar com o Instagram.") + sub);
  }
  return json;
}

type Conn = { pageId: string; igId: string };
function validaConn(i: unknown): Conn {
  const c = i as Conn;
  if (!c?.pageId || !c.igId) throw new Error("Conecte o Instagram novamente.");
  return c;
}

/** Configuração pública do Login Unificado; o segredo do aplicativo fica somente no servidor. */
export const obterConfigInstagram = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => ({
    appId: process.env["META_APP_ID"] ?? null,
    configId: CONFIG_LOGIN_UNIFICADO,
    configurado: Boolean(process.env["META_APP_ID"] && process.env["META_APP_SECRET"]),
  }));

type ContaMeta = { id: string; name: string; access_token: string; instagram_business_account?: { id: string; username?: string } };

export const conectarInstagram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { accessToken?: string; code?: string; redirectUri?: string }) => {
    if (typeof i?.code === "string" && i.code && i.code.length <= 4096) {
      const redirectUri = typeof i.redirectUri === "string" && i.redirectUri ? i.redirectUri : undefined;
      if (redirectUri && (!/^https:\/\/\S+$/i.test(redirectUri) || redirectUri.length > 512)) {
        throw new Error("URL de retorno inválida.");
      }
      return redirectUri ? { code: i.code, redirectUri } : { code: i.code };
    }
    // Mantém a renovação pelo fluxo antigo disponível para integrações já existentes.
    if (typeof i?.accessToken === "string" && i.accessToken && i.accessToken.length <= 4096) return { accessToken: i.accessToken };
    throw new Error("Login da Meta não concluído.");
  })
  .handler(async ({ data, context }) => {
    const appId = process.env["META_APP_ID"];
    const appSecret = process.env["META_APP_SECRET"];
    if (!appId || !appSecret) throw new Error("A integração com a Meta não está configurada.");
    let comIg: ContaMeta[];
    if (data.code) {
      const params = new URLSearchParams({ client_id: appId, client_secret: appSecret, code: data.code });
      if (data.redirectUri) params.set("redirect_uri", data.redirectUri);
      const troca = await fetch(`${GRAPH}/oauth/access_token?${params.toString()}`);
      const token = await troca.json().catch(() => ({})) as { access_token?: string; error?: { message?: string } };
      if (!troca.ok || !token.access_token) throw new Error(token.error?.message ?? "A Meta não concluiu a autorização. Tente conectar novamente.");
      const contas = await graph<{ data: { id: string; username?: string }[] }>("/me/assigned_instagram_accounts?fields=id,username&limit=100", token.access_token);
      // No Login Unificado, o identificador da própria conta do Instagram substitui a Página nas chamadas.
      comIg = contas.data.map((ig) => ({ id: ig.id, name: ig.username ?? ig.id, access_token: token.access_token as string,
        instagram_business_account: { id: ig.id, username: ig.username } }));
    } else {
      const accessToken = data.accessToken as string;
      const longo = await fetch(
        `${GRAPH}/oauth/access_token?grant_type=fb_exchange_token&client_id=${appId}&client_secret=${appSecret}&fb_exchange_token=${encodeURIComponent(accessToken)}`,
      ).then((r) => r.json() as Promise<{ access_token?: string }>);
      const userToken = longo.access_token ?? accessToken;
      const pages = await graph<{ data: ContaMeta[] }>("/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}", userToken);
      comIg = pages.data.filter((p) => p.instagram_business_account);
    }
    if (!comIg.length) {
      throw new Error("Nenhuma conta profissional do Instagram foi autorizada. Conecte novamente e selecione sua conta.");
    }
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { encryptApiKey } = await import("@/lib/whatsapp-ai.server");
    const falha = "Não foi possível salvar o Instagram na sua conta. A tabela de conexões precisa estar configurada no banco externo.";
    const atuais = await chatDb.from("instagram_conexoes").select("ig_id").eq("user_id", context.userId);
    if (atuais.error) throw new Error(falha);
    const { limitesContasDoDono } = await import("./contas-extras.server");
    const limite = (await limitesContasDoDono(context.userId)).instagram;
    const plano = planejarConexoes(((atuais.data ?? []) as { ig_id: string }[]).map((l) => String(l.ig_id)),
      comIg.map((p) => p.instagram_business_account?.id ?? ""), limite);
    if (!plano.atualizar.length && !plano.adicionar.length) throw new Error(avisoLimiteInstagram(limite));
    const { assinarMensagensDirect } = await import("./instagram-direct.server");
    const feitas = new Set<string>();
    let adicionada: Conn & { username: string } | null = null, renovada: Conn & { username: string } | null = null;
    for (const pg of comIg) {
      const ig = pg.instagram_business_account;
      if (!ig || feitas.has(ig.id)) continue;
      const nova = plano.adicionar.includes(ig.id);
      if (!nova && !plano.atualizar.includes(ig.id)) continue;
      feitas.add(ig.id);
      const linha = { page_id: pg.id, username: ig.username ?? pg.name, token_ciphertext: await encryptApiKey(pg.access_token), updated_at: new Date().toISOString() };
      // Inserir ou atualizar separadamente funciona com a chave antiga (uma conta por dono) e com a nova (dono + conta).
      const { error } = nova
        ? await chatDb.from("instagram_conexoes").insert({ user_id: context.userId, ig_id: ig.id, ...linha })
        : await chatDb.from("instagram_conexoes").update(linha).eq("user_id", context.userId).eq("ig_id", ig.id);
      if (error) throw new Error(falha);
      await assinarMensagensDirect(pg.id, pg.access_token);
      const conexao = { pageId: pg.id, igId: ig.id, username: linha.username };
      if (nova) adicionada ??= conexao; else renovada ??= conexao;
    }
    const conexao = adicionada ?? renovada;
    if (!conexao) throw new Error(falha);
    return { ...conexao, foraDoPlano: plano.foraDoPlano };
  });

export const statusConexaoInstagram = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data, error } = await chatDb.from("instagram_conexoes").select("page_id, ig_id, username")
      .eq("user_id", context.userId).order("username", { ascending: true });
    const contas = error ? [] : ((data ?? []) as { page_id: string; ig_id: string; username: string }[])
      .map((l) => ({ pageId: String(l.page_id), igId: String(l.ig_id), username: String(l.username) }));
    const { limitesContasDoDono } = await import("./contas-extras.server");
    const limites = await limitesContasDoDono(context.userId).catch(() => null);
    const limite = limites?.instagram ?? LIMITE_INSTAGRAM;
    return { conexao: contas[0] ?? null, contas, limite, usuarioId: context.authUserId,
      aviso: error ? "A conexão permanente do Instagram ainda não foi habilitada no banco externo." : !limites ? "Não foi possível consultar as vagas contratadas. Suas contas conectadas continuam disponíveis." : null };
  });

export const desconectarInstagram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { igId: string }) => {
    if (typeof i?.igId !== "string" || !i.igId || i.igId.length > 100) throw new Error("Escolha a conta do Instagram que será desconectada.");
    return { igId: i.igId };
  })
  .handler(async ({ context, data }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { error } = await chatDb.from("instagram_conexoes").delete().eq("user_id", context.userId).eq("ig_id", data.igId);
    if (error) throw new Error("Não foi possível desvincular o Instagram. Tente novamente.");
    return { ok: true };
  });

export const listarDirectInstagram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: Conn & { busca?: string; filtro?: FiltroDirect }) => {
    validaConn(i);
    if (i.filtro && !["todos", "ia", "pendente"].includes(i.filtro)) throw new Error("Filtro inválido.");
    return { ...i, busca: (i.busca ?? "").slice(0, 100), filtro: i.filtro ?? "todos" };
  })
  .handler(async ({ data: entrada, context }) => {
    const { obterCredencialInstagram } = await import("@/lib/instagram-conexao.server");
    const data = { ...entrada, ...await obterCredencialInstagram(context.userId, entrada) };
    // Nome de usuário da própria conta: na conversa a empresa pode aparecer com outro ID.
    const meuUser = data.username?.toLowerCase() ?? (await graph<{ username?: string }>(`/${data.igId}?fields=username`, data.token)).username?.toLowerCase();
    if (!meuUser) throw new Error("Não foi possível identificar sua conta do Instagram. Conecte novamente.");
    type Resposta = {
      data: {
        id: string;
        participants?: { data: { id: string; username?: string }[] };
        messages?: { data: (MensagemGraphDirect & { id?: string; created_time: string; from?: { id: string; username?: string } })[] };
      }[];
    };
    const buscar = (campos: string) => graph<Resposta>(
      `/${data.pageId}/conversations?platform=instagram&fields=participants{id,username},messages.limit(20){${campos}}&limit=100`,
      data.token,
    );
    // Stories, mídias e compartilhamentos são opcionais: se a Meta recusar esses campos, lista só o texto.
    const chaveCampos = `${context.userId}:${data.igId}`;
    const capacidade = camposDirect.get(chaveCampos);
    const campos = capacidade && capacidade.ate > Date.now() ? capacidade.campos : CAMPOS_MENSAGEM_COMPLETOS;
    const r = await buscar(campos).catch(async (erro) => {
      if (campos === CAMPOS_MENSAGEM_BASICOS) throw erro;
      const basico = await buscar(CAMPOS_MENSAGEM_BASICOS);
      if (camposDirect.size >= 100) camposDirect.clear();
      camposDirect.set(chaveCampos, { campos: CAMPOS_MENSAGEM_BASICOS, ate: Date.now() + 5 * 60_000 });
      return basico;
    });
    const conversas = r.data.map((c) => {
      const minhas = new Set<string>([data.igId, data.pageId]);
      for (const p of c.participants?.data ?? []) {
        if (meuUser && p.username?.toLowerCase() === meuUser) minhas.add(p.id);
      }
      for (const m of c.messages?.data ?? []) {
        if (m.from?.id && m.from.username?.toLowerCase() === meuUser) minhas.add(m.from.id);
      }
      const ehMinha = (id?: string, user?: string) =>
        (!!id && minhas.has(id)) || (!!meuUser && user?.toLowerCase() === meuUser);
      const ultimaDoCliente = (c.messages?.data ?? [])
        .filter((m) => m.from?.id && !ehMinha(m.from.id, m.from.username))
        .sort((a, b) => Date.parse(b.created_time) - Date.parse(a.created_time))[0];
      const participante = (c.participants?.data ?? []).find((p) => !ehMinha(p.id, p.username));
      const clienteId = participante?.id ?? ultimaDoCliente?.from?.id ?? "";
      const cliente = c.participants?.data.find((p) => p.id === clienteId);
      const clienteUser = cliente?.username ?? ultimaDoCliente?.from?.username;
      return {
        id: c.id,
        clienteId,
        ultimaClienteEm: ultimaDoCliente?.created_time ?? null,
        nome: clienteUser ?? "Contato",
        usuario: clienteUser ? `@${clienteUser}` : "",
        msgs: (c.messages?.data ?? [])
          .slice()
          .reverse()
          .map((m) => ({
            id: m.id ?? "",
            de: (ehMinha(m.from?.id, m.from?.username) ? "humano" : "cliente") as "cliente" | "humano",
            texto: descreverMensagemGraph(m) || "(mídia)",
            hora: new Date(m.created_time).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
          })),
      };
    });
    const { estadosDirect } = await import("./instagram-direct.server");
    const estado = await estadosDirect(context.userId, data.igId, conversas.map((c) => c.clienteId).filter(Boolean));
    return conversas.map((c) => ({ ...c, manual: estado.manuais.has(c.clienteId),
      erroIa: estado.falhas.get(c.clienteId) ?? null,
      finalizada: Boolean(estado.finalizadas.get(c.clienteId)) && (!c.ultimaClienteEm || Date.parse(c.ultimaClienteEm) <= Date.parse(estado.finalizadas.get(c.clienteId) ?? "")),
      iaAtiva: estado.config.automatico && !estado.manuais.has(c.clienteId),
      msgs: c.msgs.map((m) => ({ ...m, de: estado.respostasIa.has(m.id) ? "ia" as const : m.de })),
    })).filter((c) => correspondeDirect(entrada.filtro, estado.config.automatico, c.manual, entrada.busca, `${c.nome} ${c.usuario}`, c.finalizada));
  });

export const enviarDirectInstagram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: Conn & { recipientId?: string; commentId?: string; texto: string }) => {
    validaConn(i);
    if (!i.texto?.trim() || i.texto.length > 1000) throw new Error("Escreva uma mensagem de até 1000 caracteres.");
    if (!i.recipientId && !i.commentId) throw new Error("Destinatário ausente.");
    return i;
  })
  .handler(async ({ data: entrada, context }) => {
    const { obterCredencialInstagram } = await import("@/lib/instagram-conexao.server");
    const data = { ...entrada, ...await obterCredencialInstagram(context.userId, entrada) };
    // No Direct, o nome de quem responde vai na primeira linha (dono ou colaborador com a opção ativa).
    let corpo = data.texto.trim();
    if (data.recipientId && !data.commentId) {
      const { assinaturaDoRemetente } = await import("./assinatura-mensagem.server");
      const { comNomeNoTopoDirect } = await import("./assinatura-mensagem");
      corpo = comNomeNoTopoDirect(await assinaturaDoRemetente(context).catch(() => ""), corpo);
    }
    await graph(`/${data.pageId}/messages`, data.token, {
      method: "POST",
      body: {
        recipient: data.commentId ? { comment_id: data.commentId } : { id: data.recipientId },
        ...(data.commentId ? {} : { messaging_type: "RESPONSE" }),
        message: { text: corpo },
      },
    });
    if (data.recipientId) {
      // Resposta humana pelo painel: a transferência deixa de estar pendente.
      // A mensagem já foi entregue: uma falha aqui não pode virar erro de envio.
      try {
        const { chatDb } = await import("@/integrations/supabase/chat-db.server");
        await chatDb.from("instagram_direct_ai_runs").update({ status: "sent" }).eq("user_id", context.userId).eq("ig_id", data.igId)
          .eq("igsid", data.recipientId).eq("status", "transferred");
        // Renova o prazo da pausa: a IA só reassume 24h depois da última resposta da equipe.
        await chatDb.from("instagram_direct_controles").update({ updated_at: new Date().toISOString() }).eq("user_id", context.userId).eq("ig_id", data.igId)
          .eq("igsid", data.recipientId).eq("manual", true);
      } catch { console.error("instagram direct: não foi possível baixar a transferência pendente"); }
    }
    return { ok: true };
  });

export const listarComentariosInstagram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(validaConn)
  .handler(async ({ data: entrada, context }) => {
    const { obterCredencialInstagram } = await import("@/lib/instagram-conexao.server");
    const data = { ...entrada, ...await obterCredencialInstagram(context.userId, entrada) };
    const r = await graph<{
      data: { id: string; caption?: string; comments?: { data: { id: string; text: string; username?: string }[] } }[];
    }>(`/${data.igId}/media?fields=caption,comments.limit(20){id,text,username}&limit=10`, data.token);
    return r.data.flatMap((m) =>
      (m.comments?.data ?? []).map((c) => ({
        id: c.id,
        usuario: c.username ? `@${c.username}` : "Usuário",
        post: (m.caption ?? "Publicação").slice(0, 60),
        texto: c.text,
      })),
    );
  });

export const responderComentarioInstagram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: Conn & { commentId: string; texto: string }) => {
    validaConn(i);
    if (!i.commentId || !i.texto?.trim()) throw new Error("Escreva a resposta.");
    return i;
  })
  .handler(async ({ data: entrada, context }) => {
    const { obterCredencialInstagram } = await import("@/lib/instagram-conexao.server");
    const data = { ...entrada, ...await obterCredencialInstagram(context.userId, entrada) };
    await graph(`/${data.commentId}/replies`, data.token, { method: "POST", body: { message: data.texto.trim() } });
    return { ok: true };
  });

export const metricasInstagram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(validaConn)
  .handler(async ({ data: entrada, context }) => {
    const { obterCredencialInstagram } = await import("@/lib/instagram-conexao.server");
    const data = { ...entrada, ...await obterCredencialInstagram(context.userId, entrada) };
    const perfil = await graph<{ followers_count?: number }>(`/${data.igId}?fields=followers_count`, data.token);
    const media = await graph<{
      data: { id: string; caption?: string; media_type?: string; like_count?: number; comments_count?: number }[];
    }>(`/${data.igId}/media?fields=caption,media_type,like_count,comments_count&limit=10`, data.token);
    let alcance: number | null = null;
    try {
      const until = Math.floor(Date.now() / 1000);
      const ins = await graph<{ data: { values?: { value: number }[]; total_value?: { value: number } }[] }>(
        `/${data.igId}/insights?metric=reach&period=day&metric_type=total_value&since=${until - 7 * 86400}&until=${until}`,
        data.token,
      );
      const m = ins.data[0];
      alcance = m?.total_value?.value ?? m?.values?.reduce((s, v) => s + v.value, 0) ?? null;
    } catch {
      alcance = null;
    }
    const posts = media.data.map((p) => ({
      titulo: (p.caption ?? "Publicação").slice(0, 60),
      tipo: p.media_type === "VIDEO" ? "Reels" : p.media_type === "CAROUSEL_ALBUM" ? "Carrossel" : "Foto",
      likes: p.like_count ?? 0,
      comentarios: p.comments_count ?? 0,
    }));
    return {
      seguidores: perfil.followers_count ?? 0,
      alcance,
      interacoes: posts.reduce((s, p) => s + p.likes + p.comentarios, 0),
      comentarios: posts.reduce((s, p) => s + p.comentarios, 0),
      posts,
    };
  });

// Publicação de conteúdo (instagram_content_publish): cria o contêiner, aguarda o processamento e publica.
export const criarPublicacaoInstagram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: Conn & { tipo: "IMAGE" | "REELS"; url?: string; arquivo?: string; legenda?: string }) => {
    validaConn(i);
    if (!i.arquivo && !/^https:\/\/\S+$/i.test(i.url ?? "")) throw new Error("Informe um link público começando com https://.");
    if ((i.legenda ?? "").length > 2200) throw new Error("A legenda pode ter até 2200 caracteres.");
    if (i.tipo !== "IMAGE" && i.tipo !== "REELS") throw new Error("Tipo de publicação inválido.");
    return i;
  })
  .handler(async ({ data: entrada, context }) => {
    const { obterCredencialInstagram } = await import("@/lib/instagram-conexao.server");
    const data = { ...entrada, ...await obterCredencialInstagram(context.userId, entrada) };
    let url = data.url ?? "";
    if (data.arquivo) {
      if (!data.arquivo.startsWith(`${context.userId}/`)) throw new Error("Arquivo inválido.");
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: s, error } = await supabaseAdmin.storage.from(BUCKET_MIDIA).createSignedUrl(data.arquivo, 3600);
      if (error || !s) throw new Error("Não foi possível preparar o arquivo enviado.");
      url = s.signedUrl;
    }
    const body: Record<string, string> = { caption: data.legenda?.trim() ?? "" };
    if (data.tipo === "IMAGE") body["image_url"] = url;
    else {
      body["media_type"] = "REELS";
      body["video_url"] = url;
    }
    const r = await graph<{ id: string }>(`/${data.igId}/media`, data.token, { method: "POST", body });
    return { containerId: r.id };
  });

export const statusPublicacaoInstagram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: Conn & { containerId: string }) => {
    validaConn(i);
    if (!i.containerId) throw new Error("Publicação não encontrada.");
    return i;
  })
  .handler(async ({ data: entrada, context }) => {
    const { obterCredencialInstagram } = await import("@/lib/instagram-conexao.server");
    const data = { ...entrada, ...await obterCredencialInstagram(context.userId, entrada) };
    const r = await graph<{ status_code?: string; status?: string }>(
      `/${data.containerId}?fields=status_code,status`,
      data.token,
    );
    return { status: r.status_code ?? "IN_PROGRESS", detalhe: r.status ?? "" };
  });

export const publicarInstagram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: Conn & { containerId: string }) => {
    validaConn(i);
    if (!i.containerId) throw new Error("Publicação não encontrada.");
    return i;
  })
  .handler(async ({ data: entrada, context }) => {
    const { obterCredencialInstagram } = await import("@/lib/instagram-conexao.server");
    const data = { ...entrada, ...await obterCredencialInstagram(context.userId, entrada) };
    const r = await graph<{ id: string }>(`/${data.igId}/media_publish`, data.token, {
      method: "POST",
      body: { creation_id: data.containerId },
    });
    const m = await graph<{ permalink?: string }>(`/${r.id}?fields=permalink`, data.token).catch(() => ({}) as { permalink?: string });
    return { mediaId: r.id, permalink: m.permalink ?? "" };
  });

// Arquivos enviados pela tela ficam só até a publicação (bucket privado, link assinado temporário).
const BUCKET_MIDIA = "instagram-midia";

export const prepararUploadInstagram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { nome: string; tipo: "IMAGE" | "REELS" }) => {
    const ext = (i?.nome ?? "").split(".").pop()?.toLowerCase() ?? "";
    const ok = i?.tipo === "IMAGE" ? ["jpg", "jpeg"].includes(ext) : ["mp4", "mov"].includes(ext);
    if (!ok) throw new Error(i?.tipo === "IMAGE" ? "Envie uma foto em JPEG." : "Envie um vídeo em MP4 ou MOV.");
    return { ...i, ext };
  })
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const pasta = String(context.userId);
    // Limpa sobras de envios antigos que não chegaram a ser publicados.
    const { data: antigos } = await supabaseAdmin.storage.from(BUCKET_MIDIA).list(pasta, { limit: 100 });
    const limite = Date.now() - 6 * 3600 * 1000;
    const velhos = (antigos ?? []).filter((f) => f.created_at && Date.parse(f.created_at) < limite).map((f) => `${pasta}/${f.name}`);
    if (velhos.length) await supabaseAdmin.storage.from(BUCKET_MIDIA).remove(velhos);
    const caminho = `${pasta}/${crypto.randomUUID()}.${data.ext}`;
    const { data: s, error } = await supabaseAdmin.storage.from(BUCKET_MIDIA).createSignedUploadUrl(caminho);
    if (error || !s) throw new Error("Não foi possível iniciar o envio do arquivo.");
    return { caminho, token: s.token };
  });

export const removerMidiaInstagram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { caminho: string }) => i)
  .handler(async ({ data, context }) => {
    if (!data.caminho?.startsWith(`${context.userId}/`)) return { ok: false };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.storage.from(BUCKET_MIDIA).remove([data.caminho]);
    return { ok: true };
  });

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireFacebook, requireFacebookStatus, requireFacebookConfig, requireFacebookMetricas } from "./facebook-auth";
import { paginaFacebook, janelaMessenger, correspondeDirect } from "./facebook-regras";
import { descreverMensagemGraph, type MensagemGraphDirect } from "./instagram-eventos";

export const conectarFacebook = createServerFn({ method: "POST" }).middleware([requireFacebookConfig])
  .inputValidator((i: unknown) => z.object({ accessToken: z.string().min(1).max(10000) }).parse(i))
  .handler(async ({ data, context }) => {
    const appId = process.env["META_APP_ID"], secret = process.env["META_APP_SECRET"];
    if (!appId || !secret) throw new Error("A integração com a Meta não está configurada.");
    const { graphDirect, assinarMensagensDirect } = await import("./facebook-direct.server");
    const exchange = new URL("https://graph.facebook.com/v26.0/oauth/access_token");
    exchange.search = new URLSearchParams({ grant_type: "fb_exchange_token", client_id: appId, client_secret: secret, fb_exchange_token: data.accessToken }).toString();
    const resposta = await fetch(exchange, { signal: AbortSignal.timeout(15000) });
    const longo = await resposta.json() as { access_token?: string };
    if (!resposta.ok || !longo.access_token) throw new Error("Não foi possível autorizar o Facebook. Conecte novamente.");
    const pages = await graphDirect<{ data: { id: string; name: string; access_token?: string }[] }>("/me/accounts?fields=id,name,access_token&limit=100", longo.access_token);
    const permitidas = pages.data.filter((p) => p.access_token && /^\d+$/.test(p.id));
    if (!permitidas.length) throw new Error("Nenhuma Página autorizada foi encontrada. Libere as permissões de mensagens no Facebook.");
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { encryptApiKey } = await import("./whatsapp-ai.server");
    const existentes = await chatDb.from("facebook_conexoes").select("fb_id").eq("user_id", context.userId).limit(100);
    if (existentes.error) throw new Error("A conexão do Facebook ainda precisa ser ativada na plataforma.");
    let primeira: { pageId: string; fbId: string; username: string } | null = null;
    for (const p of permitidas) {
      if (!p.access_token) continue;
      await assinarMensagensDirect(p.id, p.access_token);
      const r = await chatDb.from("facebook_conexoes").upsert({ user_id: context.userId, fb_id: p.id, page_id: p.id, username: p.name,
        token_ciphertext: await encryptApiKey(p.access_token), updated_at: new Date().toISOString() }, { onConflict: "user_id,fb_id" });
      if (r.error) throw new Error("Não foi possível salvar a Página do Facebook.");
      primeira ??= { pageId: p.id, fbId: p.id, username: p.name };
    }
    if (!primeira) throw new Error("Nenhuma Página conectada.");
    return { ...primeira, foraDoPlano: 0 };
  });

export const statusConexaoFacebook = createServerFn({ method: "GET" }).middleware([requireFacebookStatus]).handler(async ({ context }) => {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const r = await chatDb.from("facebook_conexoes").select("page_id,fb_id,username").eq("user_id", context.userId).order("username").limit(100);
  const contas = (r.data ?? []).map((c) => ({ pageId: String(c.page_id), fbId: String(c.fb_id), username: String(c.username) }));
  return { contas, conexao: contas[0] ?? null, limite: 100, usuarioId: context.authUserId,
    aviso: r.error ? "O Facebook Messenger ainda precisa ser ativado na plataforma. A conexão ficará disponível após essa preparação." : null };
});
export const desconectarFacebook = createServerFn({ method: "POST" }).middleware([requireFacebookConfig])
  .inputValidator((i: unknown) => z.object({ fbId: z.string().regex(/^\d+$/).max(100) }).parse(i))
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const r = await chatDb.from("facebook_conexoes").delete().eq("user_id", context.userId).eq("fb_id", data.fbId);
    if (r.error) throw new Error("Não foi possível desconectar a Página.");
    return { ok: true };
  });

export const listarDirectFacebook = createServerFn({ method: "POST" }).middleware([requireFacebook])
  .inputValidator((i: unknown) => z.object({ pageId: z.string().regex(/^\d+$/).max(100), fbId: z.string().regex(/^\d+$/).max(100),
    busca: z.string().max(100).default(""), filtro: z.enum(["todos", "ia", "pendente"]).default("todos") }).parse(i))
  .handler(async ({ data, context }) => {
    const { obterCredencialFacebook } = await import("./facebook-conexao.server");
    const { graphDirect, estadosDirect } = await import("./facebook-direct.server");
    const cred = await obterCredencialFacebook(context.userId, data);
    type Msg = MensagemGraphDirect & { id: string; created_time: string; from?: { id: string; name?: string } };
    type Res = { data: { id: string; participants?: { data: { id: string; name?: string }[] }; messages?: { data: Msg[] } }[] };
    const buscar = (fields: string) => graphDirect<Res>(`/${cred.pageId}/conversations?platform=messenger&fields=participants{id,name},messages.limit(20){${fields}}&limit=100`, cred.token);
    const r = await buscar("id,message,created_time,from{id,name},attachments,shares").catch(() => buscar("id,message,created_time,from{id,name}"));
    const conversas = r.data.map((c) => {
      const cliente = c.participants?.data.find((p) => p.id !== cred.pageId);
      const ultima = (c.messages?.data ?? []).filter((m) => m.from?.id !== cred.pageId).sort((a,b) => Date.parse(b.created_time)-Date.parse(a.created_time))[0];
      return { id: c.id, clienteId: cliente?.id ?? ultima?.from?.id ?? "", nome: cliente?.name ?? ultima?.from?.name ?? "Contato do Facebook", usuario: "",
        ultimaClienteEm: ultima?.created_time ?? null,
        msgs: (c.messages?.data ?? []).slice().reverse().map((m) => ({ id: m.id, de: (m.from?.id === cred.pageId ? "humano" : "cliente") as "humano" | "cliente" | "ia",
          texto: descreverMensagemGraph(m) || "(mídia)", hora: new Date(m.created_time).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) })) };
    });
    const estado = await estadosDirect(context.userId, cred.fbId, conversas.map((c) => c.clienteId).filter(Boolean));
    return conversas.map((c) => ({ ...c, manual: estado.manuais.has(c.clienteId), erroIa: estado.falhas.get(c.clienteId) ?? null,
      finalizada: Boolean(estado.finalizadas.get(c.clienteId)) && (!c.ultimaClienteEm || Date.parse(c.ultimaClienteEm) <= Date.parse(estado.finalizadas.get(c.clienteId) ?? "")),
      iaAtiva: estado.config.automatico && !estado.manuais.has(c.clienteId), msgs: c.msgs.map((m) => ({ ...m, de: estado.respostasIa.has(m.id) ? "ia" as const : m.de }))
    })).filter((c) => correspondeDirect(data.filtro, estado.config.automatico, c.manual, data.busca, c.nome, c.finalizada));
  });

export const enviarDirectFacebook = createServerFn({ method: "POST" }).middleware([requireFacebook])
  .inputValidator((i: unknown) => z.object({ pageId: z.string().regex(/^\d+$/).max(100), fbId: z.string().regex(/^\d+$/).max(100), recipientId: z.string().regex(/^\d+$/).max(100), texto: z.string().trim().min(1).max(1000) }).parse(i))
  .handler(async ({ data, context }) => {
    const { validarContatoDirect, graphDirect } = await import("./facebook-direct.server");
    const cred = await validarContatoDirect(context.userId, data, data.recipientId);
    const historico = await graphDirect<{ data: { participants?: { data: { id: string }[] }; messages?: { data: { created_time: string; from?: { id: string } }[] } }[] }>(`/${cred.pageId}/conversations?platform=messenger&fields=participants{id},messages.limit(20){created_time,from{id}}&limit=100`, cred.token);
    const conversa = historico.data.find((c) => c.participants?.data.some((p) => p.id === data.recipientId));
    const ultima = (conversa?.messages?.data ?? []).filter((m) => m.from?.id === data.recipientId).sort((a,b) => Date.parse(b.created_time)-Date.parse(a.created_time))[0];
    if (!janelaMessenger(ultima?.created_time ?? null)) throw new Error("O prazo de 24 horas do Messenger terminou. Aguarde uma nova mensagem do cliente.");
    const { assinaturaDoRemetente } = await import("./assinatura-mensagem.server");
    const { comNomeNoTopoDirect } = await import("./assinatura-mensagem");
    const texto = comNomeNoTopoDirect(await assinaturaDoRemetente(context).catch(() => ""), data.texto);
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const controle = await chatDb.from("facebook_direct_controles").upsert({ user_id: context.userId, fb_id: cred.fbId, psid: data.recipientId, manual: true, updated_at: new Date().toISOString() }, { onConflict: "user_id,fb_id,psid" });
    if (controle.error) throw new Error("Não foi possível pausar a IA para enviar com segurança.");
    await graphDirect(`/${cred.pageId}/messages`, cred.token, { recipient: { id: data.recipientId }, messaging_type: "RESPONSE", message: { text: texto } });
    await chatDb.from("facebook_direct_ai_runs").update({ status: "sent" }).eq("user_id", context.userId).eq("fb_id", cred.fbId).eq("psid", data.recipientId).eq("status", "transferred");
    return { ok: true };
  });

export const metricasFacebook = createServerFn({ method: "POST" }).middleware([requireFacebookMetricas]).inputValidator((i: unknown) => paginaFacebook.parse(i))
  .handler(async ({ data, context }) => {
    const { obterCredencialFacebook } = await import("./facebook-conexao.server");
    const { graphDirect } = await import("./facebook-direct.server");
    const cred = await obterCredencialFacebook(context.userId, data);
    const [pagina, posts] = await Promise.all([
      graphDirect<{ name?: string; followers_count?: number; fan_count?: number }>(`/${cred.pageId}?fields=name,followers_count,fan_count`, cred.token).catch(() => null),
      graphDirect<{ data: { id: string; message?: string; created_time?: string; reactions?: { summary?: { total_count?: number } }; comments?: { summary?: { total_count?: number } } }[] }>(`/${cred.pageId}/posts?fields=id,message,created_time,reactions.limit(0).summary(true),comments.limit(0).summary(true)&limit=20`, cred.token).catch(() => null),
    ]);
    return { seguidores: pagina?.followers_count ?? null, curtidas: pagina?.fan_count ?? null, aviso: !pagina || !posts ? "A Meta não disponibilizou algumas métricas. Confira as permissões da Página." : null,
      posts: (posts?.data ?? []).map((p) => ({ id: p.id, titulo: p.message?.slice(0,100) ?? "Publicação", reacoes: p.reactions?.summary?.total_count ?? null, comentarios: p.comments?.summary?.total_count ?? null })) };
  });

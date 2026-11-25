import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "crypto";
import { textoDaEntrada, iaDeveResponder, manualExpirado, type MensagemEntrada } from "@/lib/entrada-whatsapp";

type WhatsappChange = {
  field?: string;
  value?: {
    metadata?: { phone_number_id?: string };
    contacts?: { wa_id?: string; profile?: { name?: string } }[];
    messages?: {
      id?: string;
      from?: string;
      type?: string;
      timestamp?: string;
      text?: { body?: string };
      image?: { id?: string; mime_type?: string; caption?: string };
      audio?: { id?: string; mime_type?: string };
      video?: { id?: string; mime_type?: string; caption?: string };
      document?: { id?: string; mime_type?: string; caption?: string; filename?: string };
      sticker?: { id?: string; mime_type?: string };
      button?: { text?: string; payload?: string };
      interactive?: MensagemEntrada["interactive"];
      context?: { id?: string; from?: string };
    }[];
    statuses?: {
      id?: string;
      status?: string;
      errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
    }[];
  };
};

const GRAPH = "https://graph.facebook.com/v26.0";

async function responderComIa(input: {
  userId: string;
  conversationId: string;
  phoneNumberId: string;
  contactWaId: string;
  inboundMessageId: string;
  agentId: string;
}) {
  const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");

  // Agrupa rajadas: espera 8s e só responde se esta ainda for a última mensagem do cliente.
  // A resposta usa todo o histórico recente, incluindo todas as mensagens desde a última da IA.
  // "Digitando..." imediato: o cliente vê a resposta chegando enquanto agrupamos a rajada.
  void (async () => {
    const { data: n } = await chatDb.from("whatsapp_numeros").select("waba_id")
      .eq("phone_number_id", input.phoneNumberId).eq("user_id", input.userId).maybeSingle<{ waba_id: string }>();
    if (!n) return;
    const { data: a } = await chatDb.from("whatsapp_accounts").select("access_token")
      .eq("user_id", input.userId).eq("waba_id", n.waba_id).maybeSingle<{ access_token: string }>();
    if (!a?.access_token) return;
    await fetch(`${GRAPH}/${input.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${a.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", status: "read", message_id: input.inboundMessageId, typing_indicator: { type: "text" } }),
    });
  })().catch((e) => console.error("whatsapp typing", e instanceof Error ? e.message : e));
  await new Promise((resolve) => setTimeout(resolve, 6_000));
  const { data: ultima } = await chatDb
    .from("whatsapp_mensagens")
    .select("wa_message_id")
    .eq("conversa_id", input.conversationId)
    .eq("direcao", "entrada")
    .order("criado_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (ultima?.wa_message_id && ultima.wa_message_id !== input.inboundMessageId) return;


  const { error: claimError } = await chatDb.from("whatsapp_ai_runs").insert({
    inbound_message_id: input.inboundMessageId,
    user_id: input.userId,
    conversation_id: input.conversationId,
    agent_id: input.agentId,
    status: "processing",
  });
  if (claimError?.code === "23505") return;
  if (claimError) throw new Error(claimError.message);

  try {
    const [controlRes, agentRes, credentialRes, numberRes] =
      await Promise.all([
        chatDb
          .from("whatsapp_ai_conversation_controls")
          .select("*")
          .eq("user_id", input.userId)
          .eq("conversation_id", input.conversationId)
          .maybeSingle(),
        chatDb
          .from("whatsapp_ai_agents")
          .select("name, area, mission, tone, emoji_usage, language, response_length, restrictions, knowledge")
          .eq("id", input.agentId)
          .eq("user_id", input.userId)
          .maybeSingle(),
        chatDb
          .from("whatsapp_ai_credentials")
          .select("gemini_api_key_ciphertext")
          .eq("user_id", input.userId)
          .maybeSingle(),
        supabaseAdmin
          .from("whatsapp_numeros")
          .select("waba_id")
          .eq("phone_number_id", input.phoneNumberId)
          .eq("user_id", input.userId)
          .maybeSingle(),
      ]);
    // Falha de leitura no banco nunca vira "ignorada": vai para nova tentativa.
    const erroLeitura = controlRes.error ?? agentRes.error ?? credentialRes.error ?? numberRes.error;
    if (erroLeitura) throw new Error(`Leitura temporária falhou: ${erroLeitura.message}`);
    const control = controlRes.data as { manual_takeover?: boolean; redirecionado_em?: string | null; redirecionado_motivo?: string | null } | null;
    const agent = agentRes.data;
    const credential = credentialRes.data;
    const number = numberRes.data;
    let manual = Boolean(control?.manual_takeover);
    // Modo manual vindo do celular expira em 6h sem nova mensagem humana.
    if (manual && !control?.redirecionado_em && control?.redirecionado_motivo === "celular") {
      const { data: humana } = await chatDb
        .from("whatsapp_mensagens")
        .select("criado_em")
        .eq("conversa_id", input.conversationId)
        .eq("direcao", "saida")
        .eq("status", "sent")
        .order("criado_em", { ascending: false })
        .limit(1)
        .maybeSingle<{ criado_em: string }>();
      if (manualExpirado(humana?.criado_em, Date.now())) {
        manual = false;
        await chatDb
          .from("whatsapp_ai_conversation_controls")
          .update({ manual_takeover: false, redirecionado_motivo: null })
          .eq("user_id", input.userId)
          .eq("conversation_id", input.conversationId);
      }
    }
    if (manual || !agent || !credential || !number) {
      await chatDb
        .from("whatsapp_ai_runs")
        .update({ status: "skipped" })
        .eq("inbound_message_id", input.inboundMessageId);
      return;
    }

    const { data: account } = await supabaseAdmin
      .from("whatsapp_accounts")
      .select("access_token")
      .eq("user_id", input.userId)
      .eq("waba_id", number.waba_id)
      .maybeSingle();
    if (!account?.access_token) throw new Error("Autorização da Meta indisponível.");

    let { data: history, error: historyError }: { data: unknown[] | null; error: { message: string } | null } = await chatDb
      .from("whatsapp_mensagens")
      .select("direcao, texto, tipo, media_id, media_mime, criado_em")
      .eq("conversa_id", input.conversationId)
      .eq("user_id", input.userId)
      .order("criado_em", { ascending: false })
      .limit(40);
    if (historyError) {
      ({ data: history, error: historyError } = await chatDb
        .from("whatsapp_mensagens")
        .select("direcao, texto, criado_em")
        .eq("conversa_id", input.conversationId)
        .eq("user_id", input.userId)
        .order("criado_em", { ascending: false })
        .limit(40));
    }
    if (historyError) throw new Error(historyError.message);

    type Hist = {
      direcao: string;
      texto: string | null;
      tipo?: string | null;
      media_id?: string | null;
      media_mime?: string | null;
      criado_em?: string | null;
      media?: { kind: "audio" | "image"; mimeType: string; data: string };
    };
    const todas = [...((history ?? []) as Hist[])].reverse();
    // Conversa nova: depois de "Atendimento encerrado" ou de 24h sem mensagens.
    let inicio = 0;
    for (let i = 1; i < todas.length; i++) {
      const ant = Date.parse(todas[i - 1].criado_em ?? "");
      const atual = Date.parse(todas[i].criado_em ?? "");
      if (!Number.isNaN(ant) && !Number.isNaN(atual) && atual - ant > 24 * 60 * 60 * 1000) inicio = i;
      if (todas[i - 1].direcao !== "entrada" && /atendimento encerrado/i.test(todas[i - 1].texto ?? "")) inicio = i;
    }
    // Também descarta o que tiver mais de 24h em relação à mensagem atual.
    const ultimaMs = Date.parse(todas[todas.length - 1]?.criado_em ?? "");
    if (!Number.isNaN(ultimaMs)) {
      while (inicio < todas.length - 1) {
        const t = Date.parse(todas[inicio].criado_em ?? "");
        if (Number.isNaN(t) || ultimaMs - t <= 24 * 60 * 60 * 1000) break;
        inicio += 1;
      }
    }
    const ordered = todas.slice(inicio);
    const jaCumprimentou = ordered.some((m) => m.direcao !== "entrada");

    // Áudios e imagens recebidos desde a última resposta: baixa da Meta e envia ao Gemini.
    let lastOut = -1;
    ordered.forEach((m, i) => {
      if (m.direcao !== "entrada") lastOut = i;
    });
    let midias = 0;
    for (let i = lastOut + 1; i < ordered.length && midias < 6; i++) {
      const m = ordered[i];
      if ((m.tipo !== "audio" && m.tipo !== "image" && m.tipo !== "sticker") || !m.media_id) continue;
      try {
        const metaRes = await fetch(`${GRAPH}/${m.media_id}`, {
          headers: { Authorization: `Bearer ${account.access_token}` },
        });
        const meta = (await metaRes.json().catch(() => ({}))) as { url?: string; mime_type?: string };
        if (!metaRes.ok || !meta.url) continue;
        const fileRes = await fetch(meta.url, {
          headers: { Authorization: `Bearer ${account.access_token}` },
        });
        if (!fileRes.ok) continue;
        const buf = new Uint8Array(await fileRes.arrayBuffer());
        if (buf.byteLength > 15 * 1024 * 1024) continue;
        const fallback = m.tipo === "audio" ? "audio/ogg" : m.tipo === "sticker" ? "image/webp" : "image/jpeg";
        const mime = (meta.mime_type ?? m.media_mime ?? fallback).split(";")[0].trim();
        m.media = {
          kind: m.tipo === "audio" ? "audio" : "image",
          mimeType: mime,
          data: Buffer.from(buf).toString("base64"),
        };
        midias++;
      } catch (e) {
        console.error("whatsapp ai media", e instanceof Error ? e.message : e);
      }
    }

    const { decryptApiKey, generateGeminiReply } = await import("@/lib/whatsapp-ai.server");
    const regraRes = await chatDb
      .from("whatsapp_ai_agents")
      .select("quando_redirecionar")
      .eq("id", input.agentId)
      .eq("user_id", input.userId)
      .maybeSingle<{ quando_redirecionar: string | null }>();
    const assuntosRes = await chatDb
      .from("whatsapp_ai_agents")
      .select("assuntos")
      .eq("id", input.agentId)
      .eq("user_id", input.userId)
      .maybeSingle<{ assuntos: unknown }>();
    const { normalizarAssuntos } = await import("@/lib/assuntos-ia");
    let uso: { prompt: number; output: number; cached: number; total: number } | null = null;
    const chaveGemini = await decryptApiKey(credential.gemini_api_key_ciphertext);
    const gerar = () => generateGeminiReply({
      apiKey: chaveGemini,
      agent: { ...agent, quando_redirecionar: regraRes.error ? null : regraRes.data?.quando_redirecionar ?? null, assuntos: assuntosRes.error ? [] : normalizarAssuntos(assuntosRes.data?.assuntos) },
      // Contexto: somente as 20 últimas mensagens da conversa atual.
      // Mensagem que a Meta não entregou (ex.: clique em anúncio): a IA inicia o atendimento.
      history: ordered.slice(-20).map((m) =>
        m.direcao === "entrada" && m.tipo === "unsupported"
          ? {
              ...m,
              texto:
                "[Aviso do sistema: o cliente enviou uma mensagem que não pôde ser lida (provavelmente veio de um anúncio). Inicie o atendimento conforme suas instruções. Se elas não orientarem esse início, apenas dê as boas-vindas e pergunte como pode ajudar. Não mencione este aviso.]",
            }
          : m,
      ),
      jaCumprimentou,
      onUsage: (u) => {
        uso = u;
      },
    });
    let respostaIa: string;
    try {
      respostaIa = await gerar();
    } catch (e) {
      // Instabilidade momentânea (ex.: 503): uma nova tentativa antes de falhar.
      console.warn("whatsapp ai nova tentativa", e instanceof Error ? e.message : e);
      await new Promise((r) => setTimeout(r, 3_000));
      respostaIa = await gerar();
    }
    if (uso) {
      const u = uso as { prompt: number; output: number; cached: number; total: number };
      // Falha aqui (ex.: migração pendente) não afeta o atendimento.
      const r = await chatDb
        .from("whatsapp_ai_runs")
        .update({
          prompt_tokens: u.prompt,
          output_tokens: u.output,
          cached_tokens: u.cached,
          total_tokens: u.total,
        })
        .eq("inbound_message_id", input.inboundMessageId);
      if (r.error) console.warn("whatsapp ai tokens", r.error.message);
    }
    const { lerMarcadores, pediuHumano } = await import("@/lib/marcadores-ia");
    const marc = lerMarcadores(respostaIa);
    const ultimaEntrada = [...ordered].reverse().find((m) => m.direcao === "entrada")?.texto ?? "";
    // Pedido explícito de humano sempre transfere, mesmo que a IA não tenha marcado.
    const redirecionar =
      marc.redirecionar ?? (pediuHumano(ultimaEntrada) ? "Cliente pediu para falar com um atendente" : null);
    const concluido = !redirecionar && marc.concluido;
    const reply = redirecionar
      ? "Vou te transferir para um atendente, só um momento."
      : marc.limpo || "Certo! Um momento, por favor.";

    // O nome do topo é lido no momento do envio: se o assistente for renomeado, a próxima mensagem já sai com o nome novo.
    const assinaturaRes = await chatDb
      .from("whatsapp_ai_agents")
      .select("name, assinar_nome")
      .eq("id", input.agentId)
      .eq("user_id", input.userId)
      .maybeSingle<{ name: string | null; assinar_nome: boolean | null }>();
    const nomeAssinatura = (assinaturaRes.data?.name ?? agent.name).replace(/\*/g, "").trim();
    const corpoResposta =
      !assinaturaRes.error && assinaturaRes.data?.assinar_nome && nomeAssinatura
        ? `*${nomeAssinatura}*\n\n${reply}`
        : reply;

    const sendResponse = await fetch(`${GRAPH}/${input.phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${account.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: input.contactWaId,
        type: "text",
        text: { body: corpoResposta },
      }),
    });
    const sendPayload = (await sendResponse.json().catch(() => ({}))) as {
      messages?: { id?: string }[];
      error?: { message?: string };
    };
    if (!sendResponse.ok) throw new Error(sendPayload.error?.message ?? "A Meta recusou a resposta.");

    const now = new Date().toISOString();
    const { error: saveError } = await chatDb.from("whatsapp_mensagens").insert({
      conversa_id: input.conversationId,
      user_id: input.userId,
      wa_message_id: sendPayload.messages?.[0]?.id ?? null,
      direcao: "saida",
      tipo: "text",
      texto: reply,
      status: "enviada",
      criado_em: now,
    });
    if (saveError) throw new Error(saveError.message);
    await chatDb
      .from("whatsapp_conversas")
      .update({ ultima_mensagem: reply, ultima_em: now })
      .eq("id", input.conversationId);
    await chatDb
      .from("whatsapp_ai_runs")
      .update({ status: "completed", error_message: null })
      .eq("inbound_message_id", input.inboundMessageId);

    if (redirecionar) {
      const base = { user_id: input.userId, conversation_id: input.conversationId, manual_takeover: true };
      const r = await chatDb
        .from("whatsapp_ai_conversation_controls")
        .upsert({ ...base, redirecionado_em: now, redirecionado_motivo: redirecionar });
      if (r.error) {
        await chatDb.from("whatsapp_ai_conversation_controls").upsert(base);
      }
      const { notificarAtendimento } = await import("@/lib/notificacoes-atendimento.server");
      await notificarAtendimento(chatDb, {
        tipo: "transbordo",
        userId: input.userId,
        agentId: input.agentId,
        conversationId: input.conversationId,
        contactWaId: input.contactWaId,
        phoneNumberId: input.phoneNumberId,
        accessToken: account.access_token,
        apiKey: await decryptApiKey(credential.gemini_api_key_ciphertext),
        historico: ordered,
        motivo: redirecionar,
      });
      return;
    }

    if (concluido) {
      // Lead concluiu o roteiro: a despedida já foi enviada; transfere e avisa a equipe.
      await chatDb
        .from("whatsapp_ai_conversation_controls")
        .upsert({
          user_id: input.userId,
          conversation_id: input.conversationId,
          manual_takeover: true,
          redirecionado_em: now,
          redirecionado_motivo: "Atendimento concluído (lead qualificado)",
        });
      const { notificarAtendimento } = await import("@/lib/notificacoes-atendimento.server");
      await notificarAtendimento(chatDb, {
        tipo: "completo",
        concluido: true,
        userId: input.userId,
        agentId: input.agentId,
        conversationId: input.conversationId,
        contactWaId: input.contactWaId,
        phoneNumberId: input.phoneNumberId,
        accessToken: account.access_token,
        apiKey: await decryptApiKey(credential.gemini_api_key_ciphertext),
        historico: [...ordered, { direcao: "saida", texto: reply }],
      });
    }

    // Captura dos dados configurados no assistente (falha aqui não afeta a resposta).
    try {
      const { data: cfg } = await chatDb
        .from("whatsapp_ai_agents")
        .select("name, capture_fields")
        .eq("id", input.agentId)
        .maybeSingle<{ name: string | null; capture_fields: string[] | null }>();
      const fields = (cfg?.capture_fields ?? []).filter((f) => typeof f === "string" && f.trim());
      if (fields.length) {
        const { data: conv } = await chatDb
          .from("whatsapp_conversas")
          .select("dados_capturados, contato_nome")
          .eq("id", input.conversationId)
          .maybeSingle<{ dados_capturados: Record<string, string> | null; contato_nome: string | null }>();
        const atual = conv?.dados_capturados ?? {};
        const { extractCapturedData } = await import("@/lib/whatsapp-ai.server");
        const novos = await extractCapturedData({
          apiKey: await decryptApiKey(credential.gemini_api_key_ciphertext),
          fields,
          history: [...ordered, { direcao: "saida", texto: reply }],
          current: atual,
        });
        if (Object.keys(novos).length) {
          const dados = { ...atual, ...novos };
          await chatDb
            .from("whatsapp_conversas")
            .update({ dados_capturados: dados })
            .eq("id", input.conversationId);
          const { salvarLeadDoAtendente } = await import("@/lib/leads-ia.server");
          await salvarLeadDoAtendente(chatDb, {
            userId: input.userId,
            origem: "whatsapp",
            whatsapp: input.contactWaId,
            nome: conv?.contato_nome ?? null,
            agenteId: input.agentId,
            agenteNome: cfg?.name ?? null,
            conversaId: input.conversationId,
            dados,
          });
          const { notificarAtendimento } = await import("@/lib/notificacoes-atendimento.server");
          await notificarAtendimento(chatDb, {
            tipo: "completo",
            userId: input.userId,
            agentId: input.agentId,
            conversationId: input.conversationId,
            contactWaId: input.contactWaId,
            phoneNumberId: input.phoneNumberId,
            accessToken: account.access_token,
            apiKey: await decryptApiKey(credential.gemini_api_key_ciphertext),
            historico: ordered,
          });
        }
      }
    } catch (e) {
      console.error("whatsapp ai captura", e instanceof Error ? e.message : e);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : "Falha inesperada.";
    await chatDb
      .from("whatsapp_ai_runs")
      .update({ status: "failed", error_message: message })
      .eq("inbound_message_id", input.inboundMessageId);
    console.error("whatsapp ai reply", message);
  }
}

type CoexMsg = {
  id?: string;
  from?: string;
  to?: string;
  type?: string;
  timestamp?: string;
  text?: { body?: string };
  image?: { id?: string; mime_type?: string; caption?: string };
  audio?: { id?: string; mime_type?: string };
  video?: { id?: string; mime_type?: string; caption?: string };
  document?: { id?: string; mime_type?: string; caption?: string; filename?: string };
  sticker?: { id?: string; mime_type?: string };
};

// Grava mensagem vinda do app do celular (echo) ou do histórico sincronizado.
// Nunca aciona IA, som ou contador de não lidas.
async function salvarMensagemCoexistencia(
  phoneNumberId: string,
  contatoWaId: string,
  m: CoexMsg,
  direcao: "entrada" | "saida",
  pausarIa: boolean,
) {
  const waId = contatoWaId.replace(/\D/g, "");
  if (!waId || !m.id) return;
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const { data: numero } = await chatDb
    .from("whatsapp_numeros")
    .select("user_id")
    .eq("phone_number_id", phoneNumberId)
    .maybeSingle<{ user_id: string }>();
  if (!numero) return;

  const midia = m.image ?? m.audio ?? m.video ?? m.document ?? m.sticker;
  const rotulo =
    m.type === "image" ? "📷 Foto"
    : m.type === "audio" ? "🎤 Áudio"
    : m.type === "video" ? "🎬 Vídeo"
    : m.type === "sticker" ? "🌟 Figurinha"
    : m.type === "document" ? `📎 ${m.document?.filename ?? "Documento"}`
    : `[${m.type ?? "mensagem"}]`;
  const texto =
    m.type === "text" ? (m.text?.body ?? "")
    : (m.image?.caption ?? m.video?.caption ?? m.document?.caption ?? rotulo);
  const quando = m.timestamp
    ? new Date(Number(m.timestamp) * 1000).toISOString()
    : new Date().toISOString();

  const { data: existente } = await chatDb
    .from("whatsapp_conversas")
    .select("id, ultima_em")
    .eq("phone_number_id", phoneNumberId)
    .eq("contato_wa_id", waId)
    .maybeSingle<{ id: string; ultima_em: string | null }>();
  let conversaId = existente?.id;
  if (!conversaId) {
    const { data: nova } = await chatDb
      .from("whatsapp_conversas")
      .insert({
        user_id: numero.user_id,
        phone_number_id: phoneNumberId,
        contato_wa_id: waId,
        ultima_mensagem: texto,
        ultima_em: quando,
      })
      .select("id")
      .maybeSingle<{ id: string }>();
    conversaId = nova?.id;
  }
  if (!conversaId) return;

  const { data: dup } = await chatDb
    .from("whatsapp_mensagens")
    .select("id")
    .eq("wa_message_id", m.id)
    .maybeSingle();
  if (dup) return;

  const base = {
    conversa_id: conversaId,
    user_id: numero.user_id,
    wa_message_id: m.id,
    direcao,
    tipo: m.type ?? "text",
    texto,
    status: direcao === "saida" ? "sent" : "recebida",
    criado_em: quando,
  };
  let { error } = await chatDb.from("whatsapp_mensagens").insert({
    ...base,
    media_id: midia?.id ?? null,
    media_mime: midia?.mime_type ?? null,
    media_nome: m.document?.filename ?? null,
  });
  if (error && (error.code === "42703" || error.code === "PGRST204")) {
    ({ error } = await chatDb.from("whatsapp_mensagens").insert(base));
  }
  if (error) {
    if (error.code !== "23505") console.error("whatsapp coexistencia", error.message);
    return;
  }

  if (!existente?.ultima_em || new Date(quando) >= new Date(existente.ultima_em)) {
    await chatDb
      .from("whatsapp_conversas")
      .update({ ultima_mensagem: texto, ultima_em: quando })
      .eq("id", conversaId);
  }

  if (pausarIa) {
    const { data: ctrl } = await chatDb
      .from("whatsapp_ai_conversation_controls")
      .select("conversation_id")
      .eq("user_id", numero.user_id)
      .eq("conversation_id", conversaId)
      .maybeSingle();
    if (ctrl) {
      await chatDb
        .from("whatsapp_ai_conversation_controls")
        .update({ manual_takeover: true })
        .eq("user_id", numero.user_id)
        .eq("conversation_id", conversaId);
      // Só marca como "celular" quando não é um redirecionamento/conclusão da IA.
      await chatDb
        .from("whatsapp_ai_conversation_controls")
        .update({ redirecionado_motivo: "celular" })
        .eq("user_id", numero.user_id)
        .eq("conversation_id", conversaId)
        .is("redirecionado_em", null);
    } else {
      const r = await chatDb.from("whatsapp_ai_conversation_controls").insert({
        user_id: numero.user_id,
        conversation_id: conversaId,
        manual_takeover: true,
        redirecionado_motivo: "celular",
      });
      if (r.error) {
        await chatDb.from("whatsapp_ai_conversation_controls").insert({
          user_id: numero.user_id,
          conversation_id: conversaId,
          manual_takeover: true,
        });
      }
    }
  }
}

/** Novo ciclo (24h sem mensagens) devolve a conversa ao padrão do assistente. */
async function aplicarCicloIa(input: { userId: string; conversaId: string; agentId: string; quando: string }) {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const [{ data: anterior }, { data: ctrl }, agenteRes] = await Promise.all([
    chatDb
      .from("whatsapp_mensagens")
      .select("criado_em")
      .eq("conversa_id", input.conversaId)
      .lt("criado_em", input.quando)
      .order("criado_em", { ascending: false })
      .limit(1)
      .maybeSingle<{ criado_em: string }>(),
    chatDb
      .from("whatsapp_ai_conversation_controls")
      .select("conversation_id")
      .eq("user_id", input.userId)
      .eq("conversation_id", input.conversaId)
      .maybeSingle(),
    chatDb
      .from("whatsapp_ai_agents")
      .select("auto_atender")
      .eq("id", input.agentId)
      .maybeSingle<{ auto_atender: boolean | null }>(),
  ]);
  const autoAtender = agenteRes.error ? true : agenteRes.data?.auto_atender !== false;
  const novoCiclo =
    !anterior?.criado_em ||
    Date.parse(input.quando) - Date.parse(anterior.criado_em) > 24 * 60 * 60 * 1000;
  if (!novoCiclo && ctrl) return;
  if (!novoCiclo && !ctrl && autoAtender) return;
  const registro = {
    user_id: input.userId,
    conversation_id: input.conversaId,
    manual_takeover: !autoAtender,
    atendente_membro_id: null,
  };
  const { error } = await chatDb.from("whatsapp_ai_conversation_controls").upsert(registro);
  if (error) {
    const { atendente_membro_id: _m, ...semMembro } = registro;
    void _m;
    await chatDb.from("whatsapp_ai_conversation_controls").upsert(semMembro);
  }
}

/** Recupera respostas que falharam (ex.: instabilidade da IA) nos últimos 30 minutos. */
async function recuperarFalhas() {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const limite = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const { data: runs, error } = await chatDb
    .from("whatsapp_ai_runs")
    .select("inbound_message_id, user_id, conversation_id, agent_id, updated_at")
    .eq("status", "failed")
    .gte("created_at", limite)
    .lte("updated_at", new Date(Date.now() - 60 * 1000).toISOString())
    .order("updated_at", { ascending: true })
    .limit(3);
  if (error || !runs?.length) return;
  for (const run of runs as { inbound_message_id: string; user_id: string; conversation_id: string; agent_id: string | null }[]) {
    if (!run.agent_id) continue;
    const { data: conv } = await chatDb
      .from("whatsapp_conversas")
      .select("phone_number_id, contato_wa_id")
      .eq("id", run.conversation_id)
      .maybeSingle<{ phone_number_id: string; contato_wa_id: string }>();
    if (!conv) continue;
    const { error: delErr } = await chatDb
      .from("whatsapp_ai_runs")
      .delete()
      .eq("inbound_message_id", run.inbound_message_id)
      .eq("status", "failed");
    if (delErr) continue;
    await responderComIa({
      userId: run.user_id,
      conversationId: run.conversation_id,
      phoneNumberId: conv.phone_number_id,
      contactWaId: conv.contato_wa_id,
      inboundMessageId: run.inbound_message_id,
      agentId: run.agent_id,
    });
  }
}

async function processarEvento(body: string) {
  const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const payload = JSON.parse(body) as {
    entry?: { changes?: WhatsappChange[] }[];
  };
  const tarefasIa: Promise<unknown>[] = [];

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      const phoneNumberId = value?.metadata?.phone_number_id;
      if (!phoneNumberId) continue;

      // Atualiza o status das mensagens que enviamos.
      for (const status of value?.statuses ?? []) {
        if (!status.id) continue;
        await chatDb
          .from("whatsapp_mensagens")
          .update({
            status:
              status.status === "failed" && status.errors?.[0]?.code
                ? `failed:${status.errors[0].code}`
                : status.status ?? null,
          })
          .eq("wa_message_id", status.id);
        if (status.status === "failed") {
          const e = status.errors?.[0];
          const motivo = e
            ? `${e.error_data?.details ?? e.message ?? e.title ?? "Falha na entrega"} (código ${e.code ?? "?"})`
            : "A Meta não entregou a mensagem.";
          console.error("WhatsApp entrega falhou", status.id, JSON.stringify(status.errors ?? []));
          // Campanha: o contato passa a aparecer como falha, com o motivo da Meta.
          const { data: contato } = await chatDb
            .from("whatsapp_campanha_contatos")
            .update({ status: "falhou", erro: motivo })
            .eq("wa_message_id", status.id)
            .eq("status", "enviado")
            .select("campanha_id")
            .maybeSingle<{ campanha_id: string }>();
          if (contato) {
            const { data: c } = await chatDb
              .from("whatsapp_campanhas")
              .select("enviados, falhas")
              .eq("id", contato.campanha_id)
              .maybeSingle<{ enviados: number; falhas: number }>();
            if (c) {
              await chatDb
                .from("whatsapp_campanhas")
                .update({ enviados: Math.max(0, c.enviados - 1), falhas: c.falhas + 1, erro: motivo })
                .eq("id", contato.campanha_id);
            }
          }
        }
      }

      // Coexistência: mensagens enviadas pelo celular (echoes) e histórico antigo.
      const extra = value as unknown as {
        message_echoes?: CoexMsg[];
        history?: { threads?: { id?: string; messages?: CoexMsg[] }[] }[];
      };
      if (change.field === "smb_message_echoes" || extra?.message_echoes?.length) {
        for (const m of extra.message_echoes ?? []) {
          await salvarMensagemCoexistencia(phoneNumberId, m.to ?? "", m, "saida", true);
        }
        continue;
      }
      if (change.field === "history" || extra?.history?.length) {
        for (const h of extra.history ?? []) {
          for (const t of h.threads ?? []) {
            for (const m of t.messages ?? []) {
              const contato = t.id ?? (m.from && m.to ? (m.from === t.id ? m.from : m.to) : "");
              const saida = Boolean(m.from && contato && m.from !== contato);
              await salvarMensagemCoexistencia(phoneNumberId, contato ?? "", m, saida ? "saida" : "entrada", false);
            }
          }
        }
        continue;
      }

      const mensagens = value?.messages ?? [];
      if (mensagens.length === 0) continue;

      const { data: numero } = await supabaseAdmin
        .from("whatsapp_numeros")
        .select("user_id, whatsapp_ai_agent_id")
        .eq("phone_number_id", phoneNumberId)
        .maybeSingle();
      if (!numero) continue;

      for (const mensagem of mensagens) {
        const waId = mensagem.from;
        if (!waId) continue;

        const contato = value?.contacts?.find((c) => c.wa_id === waId);
        const midia =
          mensagem.image ?? mensagem.audio ?? mensagem.video ?? mensagem.document ?? mensagem.sticker;
        const rotuloMidia =
          mensagem.type === "image"
            ? "📷 Foto"
            : mensagem.type === "audio"
              ? "🎤 Áudio"
              : mensagem.type === "video"
                ? "🎬 Vídeo"
                : mensagem.type === "sticker"
                  ? "🌟 Figurinha"
                  : mensagem.type === "document"
                  ? `📎 ${mensagem.document?.filename ?? "Documento"}`
                  : mensagem.type === "unsupported"
                    ? "⚠️ Mensagem não disponível pela API oficial (veja no celular)"
                    : `[${mensagem.type ?? "mídia"}]`;
        if (mensagem.type === "unsupported") {
          console.warn("whatsapp mensagem unsupported", JSON.stringify(mensagem).slice(0, 1000));
        }
        const texto =
          textoDaEntrada(mensagem) ??
            (mensagem.image?.caption ??
               mensagem.video?.caption ??
               mensagem.document?.caption ??
               rotuloMidia);
        const quando = mensagem.timestamp
          ? new Date(Number(mensagem.timestamp) * 1000).toISOString()
          : new Date().toISOString();

        // Nome salvo manualmente pelo usuário (menu de opções da conversa) não é sobrescrito pelo perfil do WhatsApp.
        const { data: conversaExistente } = await chatDb
          .from("whatsapp_conversas")
          .select("contato_nome")
          .eq("phone_number_id", phoneNumberId)
          .eq("contato_wa_id", waId)
          .maybeSingle<{ contato_nome: string | null }>();
        const nomeSalvo = conversaExistente?.contato_nome?.trim() || null;

        const { data: conversa, error: conversaError } = await chatDb
          .from("whatsapp_conversas")
          .upsert(
            {
              user_id: numero.user_id,
              phone_number_id: phoneNumberId,
              contato_wa_id: waId,
              contato_nome: nomeSalvo ?? contato?.profile?.name ?? null,
              ultima_mensagem: texto,
              ultima_em: quando,
            },
            { onConflict: "phone_number_id,contato_wa_id" }
          )
          .select("id, nao_lidas")
          .maybeSingle<{ id: string; nao_lidas: number | null }>();
        if (conversaError) {
          console.error("whatsapp webhook conversa", conversaError.message);
        }
        if (!conversa) continue;

        const baseMensagem = {
          conversa_id: conversa.id,
          user_id: numero.user_id,
          wa_message_id: mensagem.id ?? null,
          direcao: "entrada",
          tipo: mensagem.type ?? "text",
          texto,
          status: "recebida",
          criado_em: quando,
        };
        let { error: mensagemError } = await chatDb.from("whatsapp_mensagens").insert({
          ...baseMensagem,
          media_id: midia?.id ?? null,
          media_mime: midia?.mime_type ?? null,
          media_nome: mensagem.document?.filename ?? null,
        });
        if (
          mensagemError &&
          (mensagemError.code === "42703" ||
            mensagemError.code === "PGRST204" ||
            /column .* does not exist|media_id/i.test(mensagemError.message ?? ""))
        ) {
          ({ error: mensagemError } = await chatDb.from("whatsapp_mensagens").insert(baseMensagem));
        }

        if (mensagemError) {
          if (mensagemError.code === "23505") continue;
          console.error("whatsapp webhook mensagem", mensagemError.message);
          continue;
        }

        await chatDb
          .from("whatsapp_conversas")
          .update({ nao_lidas: (conversa.nao_lidas ?? 0) + 1 })
          .eq("id", conversa.id);

        if (numero.whatsapp_ai_agent_id) {
          try {
            await aplicarCicloIa({
              userId: numero.user_id,
              conversaId: conversa.id,
              agentId: numero.whatsapp_ai_agent_id,
              quando,
            });
          } catch (e) {
            console.error("whatsapp ciclo ia", e instanceof Error ? e.message : e);
          }
        }

        // Fluxos rodam antes da IA.
        let tratadoPeloFluxo = false;
        if (mensagem.id && (mensagem.type === "text" || mensagem.type === "interactive" || mensagem.type === "button")) {
          try {
            const { processarFluxoWhatsapp } = await import("@/lib/whatsapp-fluxos.server");
            tratadoPeloFluxo = await processarFluxoWhatsapp({
              userId: numero.user_id,
              conversaId: conversa.id,
              phoneNumberId,
              contatoWaId: waId,
              texto: texto ?? "",
              waMessageId: mensagem.id,
            });
          } catch (e) {
            console.error("whatsapp fluxo", e instanceof Error ? e.message : e);
          }
        }

        if (
          !tratadoPeloFluxo &&
          iaDeveResponder(mensagem.type) &&
          mensagem.id &&
          numero.whatsapp_ai_agent_id
        ) {
          tarefasIa.push(responderComIa({
            userId: numero.user_id,
            conversationId: conversa.id,
            phoneNumberId,
            contactWaId: waId,
            inboundMessageId: mensagem.id,
            agentId: numero.whatsapp_ai_agent_id,
          }));
        }
      }
    }
  }
  await Promise.allSettled(tarefasIa);
}

export const Route = createFileRoute("/api/public/webhooks/whatsapp")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const mode = url.searchParams.get("hub.mode");
        const token = url.searchParams.get("hub.verify_token");
        const challenge = url.searchParams.get("hub.challenge");
        const expected = process.env["META_WHATSAPP_VERIFY_TOKEN"];
        if (mode === "subscribe" && expected && token === expected) {
          return new Response(challenge ?? "", { status: 200 });
        }
        return new Response("Forbidden", { status: 403 });
      },
      POST: async ({ request }) => {
        const appSecret = process.env["META_APP_SECRET"];
        const signature = request.headers.get("x-hub-signature-256");
        const body = await request.text();

        if (!appSecret || !signature?.startsWith("sha256=")) {
          return new Response("Invalid signature", { status: 401 });
        }
        const expected = createHmac("sha256", appSecret).update(body).digest("hex");
        const received = signature.slice("sha256=".length);
        if (
          received.length !== expected.length ||
          !timingSafeEqual(Buffer.from(received), Buffer.from(expected))
        ) {
          return new Response("Invalid signature", { status: 401 });
        }

        // A Meta exige resposta rápida: confirma na hora e processa em segundo plano.
        const { emSegundoPlano } = await import("@/lib/segundo-plano.server");
        await emSegundoPlano(
          (async () => {
            try {
              await processarEvento(body);
            } catch (erro) {
              console.error("whatsapp webhook", erro);
            }
            try {
              await recuperarFalhas();
            } catch (erro) {
              console.error("whatsapp recuperacao", erro);
            }
          })(),
        );
        return new Response("ok", { status: 200 });
      },
    },
  },
});

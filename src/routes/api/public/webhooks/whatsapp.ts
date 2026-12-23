import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "crypto";
import { deveRecuperar, segundaFalha, erroBloqueante, TAG_RECUPERACAO } from "@/lib/recuperacao-regras";
import { textoDaEntrada, iaDeveResponder, TIPOS_IA, ehFinalizacao, SILENCIO_IA_MS, type MensagemEntrada } from "@/lib/entrada-whatsapp";
import { conversaAtual } from "@/lib/historico-ia";
import { carregarMensagemFinalizacao, devolverParaIa, pausarPelaEquipe, pausaVencida } from "@/lib/atendimento-humano.server";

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

// Arquivos vão dentro do pedido ao Gemini: 14 MB somados viram cerca de 19 MB, abaixo do limite de 20 MB.
const MIDIA_MAX_BYTES = 14 * 1024 * 1024;
const MIDIAS_IA: Record<string, ["audio" | "image" | "video" | "pdf", string]> = {
  audio: ["audio", "audio/ogg"], image: ["image", "image/jpeg"], sticker: ["image", "image/webp"], video: ["video", "video/mp4"], document: ["pdf", "application/pdf"],
};
const ehPdf = (mime?: string | null) => (mime ?? "").toLowerCase().startsWith("application/pdf");

async function responderComIa(input: {
  userId: string;
  conversationId: string;
  phoneNumberId: string;
  contactWaId: string;
  inboundMessageId: string;
  agentId: string;
  /** Verificação automática: a rajada já terminou, não precisa esperar. */
  semEspera?: boolean;
  profundidade?: number;
}) {
  const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");

  // Agrupa rajadas: espera 8s e só responde se esta ainda for a última mensagem do cliente.
  // A resposta usa todo o histórico recente, incluindo todas as mensagens desde a última da IA.
  if (!input.semEspera) await new Promise((resolve) => setTimeout(resolve, 10_000));
  // Uma resposta por vez: se a anterior desta conversa ainda está saindo, espera (até 40s) para considerar o que ela disse.
  for (let i = 0; i < 20; i++) {
    const { data: outra } = await chatDb.from("whatsapp_ai_runs").select("inbound_message_id")
      .eq("conversation_id", input.conversationId).eq("status", "processing").neq("inbound_message_id", input.inboundMessageId)
      .gte("created_at", new Date(Date.now() - 2 * 60_000).toISOString()).limit(1).maybeSingle();
    if (!outra) break;
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  const { data: ultima } = await chatDb
    .from("whatsapp_mensagens")
    .select("wa_message_id")
    .eq("conversa_id", input.conversationId)
    .eq("direcao", "entrada")
    .in("tipo", TIPOS_IA)
    .order("criado_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (ultima?.wa_message_id && ultima.wa_message_id !== input.inboundMessageId) return;

  // Conta sem assinatura nem cortesia: a IA não responde.
  const { automacaoLiberada } = await import("@/lib/acesso.server");
  if (!(await automacaoLiberada(input.userId))) return;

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
    const control = controlRes.data as { manual_takeover?: boolean; updated_at?: string | null } | null;
    const agent = agentRes.data;
    const credential = credentialRes.data;
    const number = numberRes.data;
    let manual = Boolean(control?.manual_takeover);
    // Pausada por qualquer motivo (equipe, botão, transferência ou conclusão): só volta depois de 12h sem mensagens.
    if (manual && await pausaVencida(chatDb, { conversaId: input.conversationId, agentId: input.agentId, pausadaEm: control?.updated_at, agora: Date.now() })) {
      manual = false;
      await chatDb
        .from("whatsapp_ai_conversation_controls")
        .update({ manual_takeover: false, redirecionado_em: null, redirecionado_motivo: null })
        .eq("user_id", input.userId)
        .eq("conversation_id", input.conversationId);
      await marcarSituacao(input.conversationId, "ativo");
    }
    if (manual || !agent || !credential || !number) {
      await chatDb
        .from("whatsapp_ai_runs")
        .update({ status: "skipped" })
        .eq("inbound_message_id", input.inboundMessageId);
      return;
    }

    // "Digitando..." só quando a IA vai mesmo responder (não em atendimento humano ou encerrado).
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
      media?: { kind: "audio" | "image" | "video" | "pdf"; mimeType: string; data: string };
      naoLido?: boolean;
    };
    const todas = [...((history ?? []) as Hist[])].reverse()
      .filter((m) => m.direcao !== "entrada" || !m.tipo || iaDeveResponder(m.tipo));
    const finalizacao = await carregarMensagemFinalizacao(chatDb, input.userId, input.agentId);
    const ordered = conversaAtual(todas, finalizacao);
    const jaCumprimentou = ordered.some((m) => m.direcao !== "entrada");

    // Áudios, imagens, vídeos e PDFs recebidos desde a última resposta: baixa da Meta e envia ao Gemini.
    let lastOut = -1;
    ordered.forEach((m, i) => {
      if (m.direcao !== "entrada") lastOut = i;
    });
    // O último PDF segue junto depois de respondido: o cliente costuma perguntar mais sobre ele.
    const ultimoPdf = ordered.map((m) => m.direcao === "entrada" && m.tipo === "document" && ehPdf(m.media_mime)).lastIndexOf(true);
    let midias = 0;
    let bytesLivres = MIDIA_MAX_BYTES;
    for (const [i, m] of ordered.entries()) {
      if ((i <= lastOut && i !== ultimoPdf) || !["audio", "image", "sticker", "video", "document"].includes(m.tipo ?? "")) continue;
      m.naoLido = true;
      if (!m.media_id || midias >= 6 || (m.tipo === "document" && !ehPdf(m.media_mime))) continue;
      try {
        const metaRes = await fetch(`${GRAPH}/${m.media_id}`, {
          headers: { Authorization: `Bearer ${account.access_token}` },
        });
        const meta = (await metaRes.json().catch(() => ({}))) as { url?: string; mime_type?: string; file_size?: number | string };
        if (!metaRes.ok || !meta.url || Number(meta.file_size ?? 0) > bytesLivres) continue;
        const fileRes = await fetch(meta.url, {
          headers: { Authorization: `Bearer ${account.access_token}` },
        });
        if (!fileRes.ok) continue;
        const buf = new Uint8Array(await fileRes.arrayBuffer());
        if (buf.byteLength > bytesLivres) continue;
        const [kind, fallback] = MIDIAS_IA[m.tipo ?? ""] ?? MIDIAS_IA.image;
        const mime = (meta.mime_type ?? m.media_mime ?? fallback).split(";")[0].trim();
        m.media = { kind, mimeType: mime, data: Buffer.from(buf).toString("base64") };
        m.naoLido = false;
        bytesLivres -= buf.byteLength;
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
    const { carregarTemperatura } = await import("@/lib/assistente-config.server");
    const temperatura = await carregarTemperatura(chatDb, input.userId, input.agentId);
    let uso: { prompt: number; output: number; cached: number; total: number } | null = null;
    const chaveGemini = await decryptApiKey(credential.gemini_api_key_ciphertext);
    // Agendamento automático: só entra quando o assistente tem a opção ativa.
    const agendaIa = await import("@/lib/agenda-ia.server");
    const cfgReuniao = await agendaIa.carregarReuniao(input.userId, input.agentId);
    const filtroControle = { user_id: input.userId, conversation_id: input.conversationId };
    const propostaReuniao = cfgReuniao.ativo ? await agendaIa.lerProposta("whatsapp_ai_conversation_controls", filtroControle) : null;
    const livresReuniao = cfgReuniao.ativo ? await agendaIa.horariosLivresAgenda(input.userId, cfgReuniao).catch(() => []) : [];
    const expedienteReuniao = cfgReuniao.ativo ? (await import("@/lib/agenda-ia")).expedienteTexto(cfgReuniao) : null;
    const telefoneCliente = `+${input.contactWaId}`;
    const marcadasCliente = cfgReuniao.ativo
      ? await agendaIa.reunioesMarcadasDoCliente({ userId: input.userId, canal: "WhatsApp", contatoId: input.contactWaId, telefone: telefoneCliente,
          textosCliente: ordered.filter((m) => m.direcao === "entrada").map((m) => m.texto ?? "") }).catch(() => [])
      : [];
    const { chaveReservaOpenAi } = await import("@/lib/openai-reserva.server");
    const chaveReserva = await chaveReservaOpenAi(chatDb, input.userId);
    const gerar = () => generateGeminiReply({
      apiKey: chaveGemini,
      reservaApiKey: chaveReserva,
      agent: { ...agent, temperatura, quando_redirecionar: regraRes.error ? null : regraRes.data?.quando_redirecionar ?? null, assuntos: assuntosRes.error ? [] : normalizarAssuntos(assuntosRes.data?.assuntos) },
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
      ...(cfgReuniao.ativo ? { agenda: { livres: livresReuniao, proposta: propostaReuniao?.inicio ?? null, reunioes: marcadasCliente, telefone: telefoneCliente, expediente: expedienteReuniao } } : {}),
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
    // Pausa feita enquanto a IA preparava a resposta: não envia.
    const pausouAgora = async () => {
      const { data } = await chatDb
        .from("whatsapp_ai_conversation_controls")
        .select("manual_takeover")
        .eq("user_id", input.userId)
        .eq("conversation_id", input.conversationId)
        .maybeSingle<{ manual_takeover: boolean | null }>();
      if (manual || !data?.manual_takeover) return false;
      await chatDb.from("whatsapp_ai_runs").update({ status: "skipped" }).eq("inbound_message_id", input.inboundMessageId);
      return true;
    };
    if (await pausouAgora()) return;

    const { lerMarcadores, pediuHumano } = await import("@/lib/marcadores-ia");
    const marc = lerMarcadores(respostaIa);
    const ultimaEntrada = [...ordered].reverse().find((m) => m.direcao === "entrada")?.texto ?? "";
    // Pedido explícito de humano sempre transfere, mesmo que a IA não tenha marcado.
    const redirecionar =
      marc.redirecionar ?? (pediuHumano(ultimaEntrada) ? "Cliente pediu para falar com um atendente" : null);
    const concluido = !redirecionar && marc.concluido;
    let reply = redirecionar
      ? "Vou te transferir para um atendente, só um momento."
      : marc.limpo || "Certo! Um momento, por favor.";
    if (cfgReuniao.ativo && !redirecionar) {
      const { decidirReuniao } = await import("@/lib/agenda-ia");
      const decisao = decidirReuniao({ texto: respostaIa, cfg: cfgReuniao, livres: livresReuniao, proposta: propostaReuniao, agora: new Date(), telefoneConhecido: telefoneCliente });
      let texto = decisao.resposta;
      if (decisao.acao === "propor") {
        await agendaIa.salvarProposta("whatsapp_ai_conversation_controls", filtroControle, null, decisao.inicio);
      } else if (decisao.acao === "agendar") {
        const contatoRes = await chatDb.from("whatsapp_conversas").select("contato_nome").eq("id", input.conversationId).maybeSingle<{ contato_nome: string | null }>();
        const resultado = await agendaIa.registrarReuniao({ userId: input.userId, cfg: cfgReuniao, inicio: decisao.inicio, contatoNome: contatoRes.data?.contato_nome ?? null, contato: telefoneCliente, canal: "WhatsApp", agenteNome: agent.name ?? null, contatoId: input.contactWaId, dados: decisao.dados });
        texto = agendaIa.respostaResultado(resultado, texto, decisao.inicio, livresReuniao, cfgReuniao.linkPadrao);
        await agendaIa.salvarProposta("whatsapp_ai_conversation_controls", filtroControle, null, null);
      } else if (decisao.proposta === "limpar" && propostaReuniao) {
        await agendaIa.salvarProposta("whatsapp_ai_conversation_controls", filtroControle, null, null);
      }
      reply = lerMarcadores(texto).limpo || reply;
    }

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

    // Última conferência, no instante do envio: a equipe pode ter respondido pelo celular nesse meio tempo.
    if (await pausouAgora()) return;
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
    // Fila por telefone: mensagem que chegou durante esta resposta é atendida em seguida.
    if (!redirecionar && !concluido && (input.profundidade ?? 0) < 2) {
      const { data: nova } = await chatDb
        .from("whatsapp_mensagens")
        .select("wa_message_id, criado_em")
        .eq("conversa_id", input.conversationId)
        .eq("direcao", "entrada")
        .in("tipo", TIPOS_IA)
        .order("criado_em", { ascending: false })
        .limit(1)
        .maybeSingle<{ wa_message_id: string | null; criado_em: string }>();
      if (nova?.wa_message_id && nova.wa_message_id !== input.inboundMessageId && nova.criado_em > (ordered[ordered.length - 1]?.criado_em ?? "")) {
        const { data: jaTem } = await chatDb
          .from("whatsapp_ai_runs")
          .select("status")
          .eq("inbound_message_id", nova.wa_message_id)
          .maybeSingle<{ status: string }>();
        if (!jaTem || jaTem.status === "skipped") {
          if (jaTem) await chatDb.from("whatsapp_ai_runs").delete().eq("inbound_message_id", nova.wa_message_id).eq("status", "skipped");
          await responderComIa({ ...input, inboundMessageId: nova.wa_message_id, semEspera: true, profundidade: (input.profundidade ?? 0) + 1 });
        }
      }
    }

    if (redirecionar) {
      const base = { user_id: input.userId, conversation_id: input.conversationId, manual_takeover: true };
      const r = await chatDb
        .from("whatsapp_ai_conversation_controls")
        .upsert({ ...base, redirecionado_em: now, redirecionado_motivo: redirecionar });
      if (r.error) {
        await chatDb.from("whatsapp_ai_conversation_controls").upsert(base);
      }
      await marcarSituacao(input.conversationId, "humano");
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
      await marcarSituacao(input.conversationId, "concluido");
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

/** Grava a situação do atendimento (coluna opcional: falha não afeta o atendimento). */
async function marcarSituacao(conversaId: string, situacao: "ativo" | "concluido" | "encerrado" | "humano") {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const { error } = await chatDb
    .from("whatsapp_conversas")
    .update({ status_atendimento: situacao, status_atendimento_em: new Date().toISOString() })
    .eq("id", conversaId);
  if (error && error.code !== "42703" && error.code !== "PGRST204") console.warn("situacao atendimento", error.message);
}

const tabelaAusente = (code?: string) => code === "42P01" || code === "PGRST205";

/** Rede de segurança: a cada 5 min, responde conversas das últimas 24h que ficaram sem resposta. */
async function rodadaRecuperacao(): Promise<Record<string, unknown>> {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const agora = Date.now();
  const iso = (d: number) => new Date(d).toISOString();

  // No máximo uma rodada a cada 5 minutos, mesmo que o agendamento chame mais vezes.
  const ultimaRodada = await chatDb
    .from("whatsapp_recuperacao_rodadas")
    .select("iniciada_em")
    .order("iniciada_em", { ascending: false })
    .limit(1)
    .maybeSingle<{ iniciada_em: string }>();
  if (ultimaRodada.data && agora - Date.parse(ultimaRodada.data.iniciada_em) < 4.5 * 60 * 1000) {
    return { ok: true, pulada: "rodada recente" };
  }
  // Trava de rodada única (expira sozinha em 4 minutos).
  await chatDb.from("whatsapp_recuperacao_trava").delete().eq("id", "global").lt("expira_em", iso(agora));
  const trava = await chatDb.from("whatsapp_recuperacao_trava").insert({ id: "global", expira_em: iso(agora + 4 * 60 * 1000) });
  if (trava.error && !tabelaAusente(trava.error.code)) return { ok: true, pulada: "outra rodada em andamento" };
  const rodada = await chatDb.from("whatsapp_recuperacao_rodadas").insert({}).select("id").maybeSingle<{ id: string }>();

  let recuperadas = 0;
  let erros = 0;
  let observacao: string | null = null;
  try {
    // Respostas travadas há mais de 5 minutos viram falha (timeout).
    await chatDb
      .from("whatsapp_ai_runs")
      .update({ status: "failed", error_message: "timeout" })
      .eq("status", "processing")
      .lt("updated_at", iso(agora - 5 * 60 * 1000));

    const { data: conversas, error } = await chatDb
      .from("whatsapp_conversas")
      .select("id, user_id, phone_number_id, contato_wa_id, contato_nome, ultima_em")
      .gte("ultima_em", iso(agora - 24 * 60 * 60 * 1000))
      .lte("ultima_em", iso(agora - 2 * 60 * 1000))
      .order("ultima_em", { ascending: true })
      .limit(60);
    if (error) throw new Error(error.message);

    const alvos: Parameters<typeof responderComIa>[0][] = [];
    for (const conv of (conversas ?? []) as { id: string; user_id: string; phone_number_id: string; contato_wa_id: string; contato_nome: string | null }[]) {
      if (alvos.length >= 10) break;
      const { data: recentes } = await chatDb
        .from("whatsapp_mensagens")
        .select("wa_message_id, direcao, tipo, criado_em")
        .eq("conversa_id", conv.id)
        .order("criado_em", { ascending: false })
        .limit(10);
      // Reação ou mensagem apagada depois da pergunta não a esconde.
      const ultima = ((recentes ?? []) as { wa_message_id: string | null; direcao: string; tipo: string | null; criado_em: string }[])
        .find((m) => m.direcao !== "entrada" || iaDeveResponder(m.tipo ?? undefined));
      if (!ultima?.wa_message_id || ultima.direcao !== "entrada" || !iaDeveResponder(ultima.tipo ?? undefined)) continue;

      const [numeroRes, chaveRes, runRes, ctrlRes, fluxoRes] = await Promise.all([
        chatDb.from("whatsapp_numeros").select("whatsapp_ai_agent_id").eq("phone_number_id", conv.phone_number_id).eq("user_id", conv.user_id).maybeSingle<{ whatsapp_ai_agent_id: string | null }>(),
        chatDb.from("whatsapp_ai_credentials").select("user_id").eq("user_id", conv.user_id).maybeSingle(),
        chatDb.from("whatsapp_ai_runs").select("status, updated_at, error_message").eq("inbound_message_id", ultima.wa_message_id).maybeSingle<{ status: string; updated_at: string | null; error_message: string | null }>(),
        chatDb.from("whatsapp_ai_conversation_controls").select("*").eq("user_id", conv.user_id).eq("conversation_id", conv.id).maybeSingle(),
        chatDb.from("whatsapp_fluxo_execucoes").select("status, ultimo_wa_message_id").eq("conversa_id", conv.id).order("created_at", { ascending: false }).limit(1).maybeSingle<{ status: string; ultimo_wa_message_id: string | null }>(),
      ]);
      // Qualquer leitura com erro: na dúvida, não responde nesta rodada.
      if (numeroRes.error || chaveRes.error || runRes.error || ctrlRes.error) continue;
      const ctrl = ctrlRes.data as { manual_takeover?: boolean; updated_at?: string | null } | null;
      const fluxo = fluxoRes.error ? null : fluxoRes.data;
      const fluxoAtivo = Boolean(
        fluxo && (fluxo.ultimo_wa_message_id === ultima.wa_message_id || !["finalizado", "encerrado"].includes(fluxo.status)),
      );
      const run = runRes.data ? { status: runRes.data.status, updatedAt: runRes.data.updated_at, errorMessage: runRes.data.error_message } : null;
      const agentId = numeroRes.data?.whatsapp_ai_agent_id ?? null;
      const decisao = deveRecuperar({
        agora,
        entradaEm: ultima.criado_em,
        tipo: ultima.tipo,
        run,
        controle: ctrl ? { manual: ctrl.manual_takeover } : null,
        silencioCumprido: Boolean(ctrl?.manual_takeover)
          && await pausaVencida(chatDb, { conversaId: conv.id, agentId, pausadaEm: ctrl?.updated_at, agora }),
        fluxoAtivo,
        temAgente: Boolean(agentId),
        temChave: Boolean(chaveRes.data),
      });
      if (!decisao.ok || !agentId) continue;

      if (segundaFalha(run)) {
        // Já tentou recuperar e falhou de novo: avisa a equipe em vez de insistir.
        await chatDb.from("whatsapp_ai_runs").update({ status: "alerta_enviado" }).eq("inbound_message_id", ultima.wa_message_id);
        await alertarEquipe(conv, agentId, `A IA não conseguiu responder ${conv.contato_nome ?? "o cliente"} (${conv.contato_wa_id}) após nova tentativa.`);
        erros += 1;
        continue;
      }
      await chatDb.from("whatsapp_ai_runs").delete().eq("inbound_message_id", ultima.wa_message_id).neq("status", "completed");
      alvos.push({
        userId: conv.user_id,
        conversationId: conv.id,
        phoneNumberId: conv.phone_number_id,
        contactWaId: conv.contato_wa_id,
        inboundMessageId: ultima.wa_message_id,
        agentId,
        semEspera: true,
      });
    }

    await Promise.allSettled(alvos.map((a) => responderComIa(a)));

    for (const a of alvos) {
      const { data: r } = await chatDb
        .from("whatsapp_ai_runs")
        .select("status, error_message")
        .eq("inbound_message_id", a.inboundMessageId)
        .maybeSingle<{ status: string; error_message: string | null }>();
      if (r?.status === "completed") {
        recuperadas += 1;
        const m = await chatDb.from("whatsapp_ai_runs").update({ recuperada_em: new Date().toISOString() }).eq("inbound_message_id", a.inboundMessageId);
        if (m.error && m.error.code !== "42703" && m.error.code !== "PGRST204") console.warn("recuperada_em", m.error.message);
      } else if (r?.status === "failed") {
        erros += 1;
        const msg = r.error_message ?? "";
        await chatDb
          .from("whatsapp_ai_runs")
          .update({ error_message: `${TAG_RECUPERACAO} ${msg}`.slice(0, 500) })
          .eq("inbound_message_id", a.inboundMessageId);
        if (erroBloqueante(msg)) {
          // Gemini sem crédito ou permissão: avisa e para esta rodada.
          await alertarEquipe({ id: a.conversationId, user_id: a.userId, phone_number_id: a.phoneNumberId, contato_wa_id: a.contactWaId, contato_nome: null }, a.agentId, `A IA está sem crédito ou sem permissão no Gemini: ${msg.slice(0, 160)}`);
          observacao = "Gemini bloqueado";
          break;
        }
      }
    }
  } catch (e) {
    observacao = e instanceof Error ? e.message.slice(0, 300) : "falha";
    console.error("whatsapp rodada recuperacao", observacao);
  } finally {
    if (rodada.data?.id) {
      await chatDb
        .from("whatsapp_recuperacao_rodadas")
        .update({ finalizada_em: new Date().toISOString(), recuperadas, erros, observacao })
        .eq("id", rodada.data.id);
    }
    await chatDb.from("whatsapp_recuperacao_trava").delete().eq("id", "global");
  }
  return { ok: true, recuperadas, erros, observacao };
}

/** Avisa a equipe pelo WhatsApp configurado no assistente (mesmo canal do transbordo). */
async function alertarEquipe(
  conv: { id: string; user_id: string; phone_number_id: string; contato_wa_id: string; contato_nome: string | null },
  agentId: string,
  motivo: string,
) {
  try {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data: numero } = await chatDb.from("whatsapp_numeros").select("waba_id").eq("phone_number_id", conv.phone_number_id).eq("user_id", conv.user_id).maybeSingle<{ waba_id: string }>();
    if (!numero) return;
    const { data: conta } = await chatDb.from("whatsapp_accounts").select("access_token").eq("user_id", conv.user_id).eq("waba_id", numero.waba_id).maybeSingle<{ access_token: string }>();
    if (!conta?.access_token) return;
    const { data: cred } = await chatDb.from("whatsapp_ai_credentials").select("gemini_api_key_ciphertext").eq("user_id", conv.user_id).maybeSingle<{ gemini_api_key_ciphertext: string }>();
    const { decryptApiKey } = await import("@/lib/whatsapp-ai.server");
    const apiKey = cred ? await decryptApiKey(cred.gemini_api_key_ciphertext).catch(() => "") : "";
    const { notificarAtendimento } = await import("@/lib/notificacoes-atendimento.server");
    await notificarAtendimento(chatDb, {
      tipo: "transbordo",
      userId: conv.user_id,
      agentId,
      conversationId: conv.id,
      contactWaId: conv.contato_wa_id,
      phoneNumberId: conv.phone_number_id,
      accessToken: conta.access_token,
      apiKey,
      historico: [],
      motivo,
    });
  } catch (e) {
    console.error("alerta equipe", e instanceof Error ? e.message : e);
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
    .select("user_id, waba_id, whatsapp_ai_agent_id")
    .eq("phone_number_id", phoneNumberId)
    .maybeSingle<{ user_id: string; waba_id: string; whatsapp_ai_agent_id: string | null }>();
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

  // A pausa vem antes de tudo: a IA pode estar a instantes de enviar a resposta dela.
  let finalizou = false;
  if (pausarIa) {
    const configurada = await carregarMensagemFinalizacao(chatDb, numero.user_id, numero.whatsapp_ai_agent_id);
    // Avisos do celular podem chegar atrasados ou fora de ordem: vale a mensagem mais recente.
    const { data: posterior } = await chatDb
      .from("whatsapp_mensagens")
      .select("texto")
      .eq("conversa_id", conversaId)
      .eq("direcao", "saida")
      .gt("criado_em", quando)
      .order("criado_em", { ascending: false })
      .limit(1)
      .maybeSingle<{ texto: string | null }>();
    const finalizacao = m.type === "text" && ehFinalizacao(texto, configurada);
    finalizou = finalizacao && !posterior;
    if (!finalizacao && !(posterior && ehFinalizacao(posterior.texto, configurada))) {
      await pausarPelaEquipe(chatDb, numero.user_id, conversaId);
    }
  }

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

  // A equipe finalizou pelo celular: a conversa volta para a IA, como no botão Finalizar.
  if (finalizou) {
    const { data: conta } = await chatDb.from("whatsapp_accounts").select("access_token")
      .eq("user_id", numero.user_id).eq("waba_id", numero.waba_id).maybeSingle<{ access_token: string | null }>();
    await devolverParaIa(chatDb, {
      userId: numero.user_id, conversaId, phoneNumberId, contatoWaId: waId,
      agentId: numero.whatsapp_ai_agent_id, token: conta?.access_token ?? null,
    });
  }
}

/** Novo ciclo (12h sem mensagens com a IA pausada; 24h nos demais casos) devolve a conversa ao padrão do assistente. */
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
      .select("conversation_id, manual_takeover, updated_at")
      .eq("user_id", input.userId)
      .eq("conversation_id", input.conversaId)
      .maybeSingle<{ conversation_id: string; manual_takeover: boolean | null; updated_at: string | null }>(),
    chatDb
      .from("whatsapp_ai_agents")
      .select("auto_atender")
      .eq("id", input.agentId)
      .maybeSingle<{ auto_atender: boolean | null }>(),
  ]);
  const autoAtender = agenteRes.error ? true : agenteRes.data?.auto_atender !== false;
  // Conta da última mensagem ou da última mudança no controle: uma pausa recém-feita não é desfeita.
  const desde = Math.max(Date.parse(anterior?.criado_em ?? "") || 0, Date.parse(ctrl?.updated_at ?? "") || 0);
  const espera = ctrl?.manual_takeover && autoAtender ? SILENCIO_IA_MS : 24 * 60 * 60 * 1000;
  const novoCiclo = Date.parse(input.quando) - desde >= espera;
  if (!novoCiclo && ctrl) return;
  if (!novoCiclo && !ctrl && autoAtender) return;
  const registro = {
    user_id: input.userId,
    conversation_id: input.conversaId,
    manual_takeover: !autoAtender,
    atendente_membro_id: null,
    // IA de volta: marca antiga faria a conversa parecer transferida.
    ...(autoAtender ? { redirecionado_em: null, redirecionado_motivo: null } : {}),
  };
  const { error } = await chatDb.from("whatsapp_ai_conversation_controls").upsert(registro);
  if (error) {
    await chatDb.from("whatsapp_ai_conversation_controls").upsert({
      user_id: registro.user_id, conversation_id: registro.conversation_id, manual_takeover: registro.manual_takeover,
    });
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
        // Agendamento da verificação automática (a cada 5 minutos).
        if (new URL(request.url).searchParams.get("recuperar") === "1") {
          const segredo = process.env["DISPAROS_CRON_SECRET"];
          if (!segredo || request.headers.get("x-cron-secret") !== segredo) {
            return new Response("Não autorizado", { status: 401 });
          }
          const resultado = await rodadaRecuperacao();
          return Response.json(resultado, { headers: { "Cache-Control": "no-store" } });
        }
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

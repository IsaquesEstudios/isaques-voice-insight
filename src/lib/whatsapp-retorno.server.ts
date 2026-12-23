// Retorno após ausência: a IA lê as últimas mensagens e retoma a conversa, só das 9h às 18h (Brasília).
import { carregarMensagemFinalizacao } from "@/lib/atendimento-humano.server";
import { ehFinalizacao } from "@/lib/entrada-whatsapp";
import { lerMarcadores } from "@/lib/marcadores-ia";
import { dentroDaJanelaDe24h, emHorarioDeRetorno, horarioRetorno, JANELA_MS, janelaDe24hAberta, proximoRetorno, RETORNO_MAX_HORAS } from "@/lib/retorno-ausencia";

const GRAPH = "https://graph.facebook.com/v26.0";
const GEMINI_MODEL = "gemini-3.5-flash-lite";
const LIMITE_POR_RODADA = 20;

type Msg = { direcao: string; texto: string | null; criado_em: string };

async function gerarRetorno(apiKey: string, agente: Record<string, string | null>, historico: Msg[]) {
  const conversa = historico
    .filter((m) => m.texto?.trim())
    .map((m) => `${m.direcao === "entrada" ? "Cliente" : "Você"}: ${m.texto}`)
    .join("\n");
  const instrucao = [
    `Você é ${agente.name}, assistente de ${agente.area}. Tom ${agente.tone}. Uso de emojis: ${agente.emoji_usage}.`,
    agente.knowledge ? `INSTRUÇÕES DO NEGÓCIO:\n${agente.knowledge}` : "",
    "O cliente parou de responder. Escreva UMA mensagem curta (até 2 frases) para retomar a conversa,",
    "com base exatamente no ponto em que ela parou (dúvida, orçamento, horário, dado pendente).",
    "Seja natural e prestativo, sem pressionar, sem cumprimentar de novo e sem inventar informações.",
    "Responda só com o texto da mensagem.",
  ].filter(Boolean).join("\n");
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: instrucao }] },
      contents: [{ role: "user", parts: [{ text: `Últimas mensagens:\n${conversa}` }] }],
      generationConfig: { maxOutputTokens: 1024 },
    }),
  });
  const p = (await r.json().catch(() => ({}))) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    error?: { message?: string };
  };
  if (!r.ok) throw new Error(p.error?.message ?? "O Gemini recusou a solicitação.");
  const texto = lerMarcadores(p.candidates?.[0]?.content?.parts?.map((x) => x.text ?? "").join("") ?? "").limpo;
  if (!texto) throw new Error("O Gemini não retornou mensagem.");
  return texto;
}

export async function processarRetornos() {
  // Retorno atrasado também respeita o horário: depois das 18h espera as 9h do dia seguinte.
  if (!emHorarioDeRetorno(Date.now())) return { retornos: 0 };
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const agora = Date.now();

  const { data: agentes, error } = await chatDb
    .from("whatsapp_ai_agents")
    .select("id, user_id, name, area, tone, emoji_usage, knowledge, assinar_nome, retorno_horas")
    .eq("retorno_ausencia", true);
  if (error || !agentes?.length) return { retornos: 0 };

  let enviados = 0;
  for (const ag of agentes as Record<string, unknown>[]) {
    if (enviados >= LIMITE_POR_RODADA) break;
    const horas = ((ag.retorno_horas as unknown[]) ?? [])
      .map(Number)
      .filter((h) => h >= 1 && h <= RETORNO_MAX_HORAS)
      .sort((a, b) => a - b);
    if (!horas.length) continue;
    const userId = ag.user_id as string;
    // Conta sem assinatura nem cortesia: a IA não escreve.
    const { automacaoLiberada } = await import("@/lib/acesso.server");
    if (!(await automacaoLiberada(userId))) continue;

    const [{ data: numeros }, { data: cred }] = await Promise.all([
      chatDb.from("whatsapp_numeros").select("phone_number_id, waba_id").eq("user_id", userId).eq("whatsapp_ai_agent_id", ag.id as string),
      chatDb.from("whatsapp_ai_credentials").select("gemini_api_key_ciphertext").eq("user_id", userId).maybeSingle(),
    ]);
    if (!numeros?.length || !cred?.gemini_api_key_ciphertext) continue;

    const finalizacao = await carregarMensagemFinalizacao(chatDb, userId, ag.id as string);
    for (const num of numeros as { phone_number_id: string; waba_id: string }[]) {
      const { data: conversas } = await chatDb
        .from("whatsapp_conversas")
        .select("id, contato_wa_id, ultima_em")
        .eq("user_id", userId)
        .eq("phone_number_id", num.phone_number_id)
        .gte("ultima_em", new Date(agora - JANELA_MS).toISOString())
        .limit(200);
      let token: string | null = null;

      for (const c of (conversas ?? []) as { id: string; contato_wa_id: string; ultima_em: string }[]) {
        if (enviados >= LIMITE_POR_RODADA) break;
        const { data: hist } = await chatDb
          .from("whatsapp_mensagens")
          .select("direcao, texto, criado_em")
          .eq("conversa_id", c.id)
          .order("criado_em", { ascending: false })
          .limit(20);
        const msgs = ((hist ?? []) as Msg[]).reverse();
        const ultima = msgs[msgs.length - 1];
        const ultimaCliente = [...msgs].reverse().find((m) => m.direcao === "entrada");
        // Só retoma quando a última mensagem foi nossa (o cliente sumiu) e a conversa não foi encerrada.
        if (!ultima || ultima.direcao === "entrada" || !ultimaCliente) continue;
        if (/atendimento encerrado/i.test(ultima.texto ?? "") || ehFinalizacao(ultima.texto, finalizacao)) continue;

        // Referência: a última mensagem antes dos retornos já enviados.
        const { data: feitos } = await chatDb
          .from("whatsapp_retornos")
          .select("horas, referencia")
          .eq("conversa_id", c.id)
          .gt("referencia", ultimaCliente.criado_em);
        const jaFeitos = (feitos ?? []) as { horas: number; referencia: string }[];
        const referencia = jaFeitos[0]?.referencia ?? ultima.criado_em;
        const proxima = proximoRetorno(horas, jaFeitos.map((f) => f.horas), new Date(referencia), agora);
        if (proxima === undefined) continue;
        const quando = horarioRetorno(new Date(referencia), proxima).getTime();
        // Fora da janela de 24h da Meta o envio é recusado: nem tentamos, e o horário fica encerrado.
        if (!dentroDaJanelaDe24h(ultimaCliente.criado_em, quando, agora)) {
          await chatDb.from("whatsapp_retornos").insert({
            user_id: userId,
            conversa_id: c.id,
            horas: proxima,
            referencia,
            status: "janela_encerrada",
            erro: "A janela de 24h do WhatsApp fechou antes do envio.",
          });
          continue;
        }
        if (quando > agora) continue;

        const { data: ctrl } = await chatDb
          .from("whatsapp_ai_conversation_controls")
          .select("manual_takeover")
          .eq("user_id", userId)
          .eq("conversation_id", c.id)
          .maybeSingle();
        if (ctrl?.manual_takeover) continue;

        // Reserva antes de enviar: evita duplicar se duas rodadas coincidirem.
        const reserva = await chatDb.from("whatsapp_retornos").insert({
          user_id: userId, conversa_id: c.id, horas: proxima, referencia, status: "enviando",
        });
        if (reserva.error) continue;

        try {
          if (!token) {
            const { data: conta } = await chatDb
              .from("whatsapp_accounts").select("access_token")
              .eq("user_id", userId).eq("waba_id", num.waba_id).maybeSingle();
            token = conta?.access_token ?? null;
          }
          if (!token) throw new Error("Autorização da Meta indisponível.");
          const { decryptApiKey } = await import("@/lib/whatsapp-ai.server");
          const texto = await gerarRetorno(await decryptApiKey(cred.gemini_api_key_ciphertext), ag as Record<string, string | null>, msgs);
          const nome = String(ag.name ?? "").replace(/\*/g, "").trim();
          const corpo = ag.assinar_nome && nome ? `*${nome}*\n\n${texto}` : texto;
          // Última conferência: a IA leva alguns segundos e a janela pode ter fechado nesse meio tempo.
          if (!janelaDe24hAberta(ultimaCliente.criado_em, Date.now())) {
            await chatDb
              .from("whatsapp_retornos")
              .update({ status: "janela_encerrada", erro: "A janela de 24h do WhatsApp fechou antes do envio." })
              .eq("conversa_id", c.id)
              .eq("horas", proxima)
              .eq("referencia", referencia);
            continue;
          }
          // A equipe pode ter assumido a conversa enquanto a IA preparava o retorno: não envia.
          const { data: pausa } = await chatDb
            .from("whatsapp_ai_conversation_controls")
            .select("manual_takeover")
            .eq("user_id", userId)
            .eq("conversation_id", c.id)
            .maybeSingle();
          // Deu 18h durante o preparo: solta a reserva e o retorno fica para as 9h.
          if (pausa?.manual_takeover || !emHorarioDeRetorno(Date.now())) {
            await chatDb.from("whatsapp_retornos").delete()
              .eq("conversa_id", c.id).eq("horas", proxima).eq("referencia", referencia).eq("status", "enviando");
            continue;
          }
          const res = await fetch(`${GRAPH}/${num.phone_number_id}/messages`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ messaging_product: "whatsapp", to: c.contato_wa_id, type: "text", text: { body: corpo } }),
          });
          const p = (await res.json().catch(() => ({}))) as { messages?: { id?: string }[]; error?: { message?: string } };
          if (!res.ok) throw new Error(p.error?.message ?? "A Meta recusou o envio.");
          const now = new Date().toISOString();
          await chatDb.from("whatsapp_mensagens").insert({
            conversa_id: c.id, user_id: userId, wa_message_id: p.messages?.[0]?.id ?? null,
            direcao: "saida", tipo: "text", texto, status: "enviada", criado_em: now,
          });
          await chatDb.from("whatsapp_conversas").update({ ultima_mensagem: texto, ultima_em: now }).eq("id", c.id);
          await chatDb.from("whatsapp_retornos").update({ status: "enviado" })
            .eq("conversa_id", c.id).eq("horas", proxima).eq("referencia", referencia);
          enviados += 1;
        } catch (e) {
          await chatDb.from("whatsapp_retornos").update({ status: "falhou", erro: e instanceof Error ? e.message : String(e) })
            .eq("conversa_id", c.id).eq("horas", proxima).eq("referencia", referencia);
        }
      }
    }
  }
  return { retornos: enviados };
}

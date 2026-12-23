import { atendimentoCompleto, dadosFinaisDoAtendente, nomeDosDados, detalhesNotificacao, dividirDetalhes, limparVariavel, montarMensagem, MODELO_NOTIFICACAO_IDIOMA, MODELO_NOTIFICACAO_NOME, type TipoNotificacao } from "./notificacoes-atendimento";

import { SILENCIO_IA_MS } from "./entrada-whatsapp";

type ChatDb = typeof import("@/integrations/supabase/chat-db.server").chatDb;
type Msg = { direcao: string; texto: string | null };

const GRAPH = "https://graph.facebook.com/v26.0";

async function resumirConversa(apiKey: string, historico: Msg[], motivo: string, pedido?: string): Promise<string> {
  const transcript = historico
    .filter((m) => m.texto?.trim())
    .slice(-20)
    .map((m) => `${m.direcao === "entrada" ? "Cliente" : "Atendente"}: ${m.texto}`)
    .join("\n");
  try {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: `${pedido ?? `Em até 4 frases, em português, explique para a equipe o que aconteceu nesta conversa e por que o cliente precisa de um atendente humano (motivo informado: ${motivo}).`} Não invente dados.\n\n${transcript}` }] }],
        generationConfig: { maxOutputTokens: 300 },
      }),
    });
    const p = (await r.json().catch(() => ({}))) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    return p.candidates?.[0]?.content?.parts?.map((x) => x.text ?? "").join("").trim() || motivo;
  } catch {
    return motivo;
  }
}

/** Um aviso por número; devolve quantos números receberam todas as partes. Instabilidade da Meta tem uma nova tentativa. */
async function enviarModelo(phoneNumberId: string, accessToken: string, numeros: string[], cliente: [string, string], partes: string[]) {
  let entregues = 0;
  for (const to of numeros) {
    let ok = true;
    for (const detalhes of partes) {
      const enviar = () => fetch(`${GRAPH}/${phoneNumberId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp", to, type: "template",
          template: {
            name: MODELO_NOTIFICACAO_NOME,
            language: { code: MODELO_NOTIFICACAO_IDIOMA },
            components: [{ type: "body", parameters: [...cliente, detalhes].map((text) => ({ type: "text", text })) }],
          },
        }),
      }).catch(() => null);
      let r = await enviar();
      if (r && (r.status === 429 || r.status >= 500)) {
        await new Promise((f) => setTimeout(f, 2_000));
        r = await enviar();
      }
      if (!r?.ok) {
        ok = false;
        console.error("notificacao whatsapp", r?.status ?? "sem resposta", (await r?.text().catch(() => "")) ?? "");
      }
    }
    if (ok) entregues += 1;
  }
  return entregues;
}

async function enviarEmails(emails: string[], aviso: { assunto: string; cliente: string; contato: string; detalhes: string }, chave: string) {
  if (!emails.length) return 0;
  const { sendTemplateEmail } = await import("./email-templates/send-email");
  let entregues = 0;
  for (const [i, email] of [...new Set(emails)].entries()) {
    try {
      const r = await sendTemplateEmail("aviso-atendimento", email, {
        templateData: { ...aviso, detalhes: aviso.detalhes.split(" | ").filter(Boolean) },
        idempotencyKey: `aviso-${chave}-${i}`,
      });
      if (r.sent) entregues += 1;
    } catch (e) {
      console.error("notificacao email", e instanceof Error ? e.message : e);
    }
  }
  return entregues;
}

const CANAIS_DIRECT = {
  Instagram: { perfis: "instagram_contact_profiles", conta: "ig_id", contato: "igsid", sem: "Instagram Direct" },
  Messenger: { perfis: "facebook_contact_profiles", conta: "fb_id", contato: "psid", sem: "Messenger" },
} as const;

/**
 * Avisa a equipe, pelos destinos configurados no assistente, que a IA do Instagram Direct ou do
 * Messenger transferiu a conversa. O WhatsApp sai por um número da própria conta.
 * Nunca lança erro: falhas não podem atrapalhar o atendimento do cliente.
 */
export async function notificarTransferenciaDirect(
  chatDb: ChatDb,
  input: { canal: keyof typeof CANAIS_DIRECT; userId: string; contaId: string; contatoId: string; mensagemId: string; agentId: string; apiKey: string; historico: Msg[]; motivo: string },
) {
  try {
    const { data: cfg, error } = await chatDb
      .from("whatsapp_ai_agents")
      .select("name, notificar_whatsapp, notificar_whatsapp_numeros, notificar_email, notificar_emails")
      .eq("id", input.agentId)
      .eq("user_id", input.userId)
      .maybeSingle<{ name: string | null; notificar_whatsapp: boolean | null; notificar_whatsapp_numeros: string[] | null; notificar_email: boolean | null; notificar_emails: string[] | null }>();
    const numeros = !error && cfg?.notificar_whatsapp ? (cfg.notificar_whatsapp_numeros ?? []) : [];
    const emails = !error && cfg?.notificar_email ? (cfg.notificar_emails ?? []) : [];
    if (!cfg || (!numeros.length && !emails.length)) return;

    const canal = CANAIS_DIRECT[input.canal];
    const { data: perfil } = await chatDb.from(canal.perfis).select("dados").eq("user_id", input.userId).eq(canal.conta, input.contaId).eq(canal.contato, input.contatoId)
      .maybeSingle<{ dados: { name?: string; username?: string } | null }>();
    const resumo = input.apiKey ? await resumirConversa(input.apiKey, input.historico, input.motivo) : input.motivo;
    const detalhes = detalhesNotificacao({ tipo: "transbordo", agente: cfg.name ?? "assistente", resumo });
    const nome = limparVariavel(perfil?.dados?.name?.trim() || "Não informado");
    const contato = limparVariavel(perfil?.dados?.username ? `${input.canal} @${perfil.dados.username}` : canal.sem);
    await enviarEmails(emails, { assunto: `Cliente precisa de atendimento humano: ${nome}`, cliente: nome, contato, detalhes }, `${input.canal}-${input.mensagemId}`);
    if (!numeros.length) return;

    const { data: linhas } = await chatDb.from("whatsapp_numeros").select("phone_number_id, waba_id, whatsapp_ai_agent_id").eq("user_id", input.userId).limit(50);
    const lista = (linhas ?? []) as { phone_number_id: string; waba_id: string; whatsapp_ai_agent_id: string | null }[];
    // Prefere o número atendido pelo mesmo assistente; senão, qualquer número da conta.
    const numero = lista.find((n) => n.whatsapp_ai_agent_id === input.agentId) ?? lista[0];
    if (!numero) { console.warn("notificacao direct: conta sem número de WhatsApp para enviar o aviso"); return; }
    const { data: conta } = await chatDb.from("whatsapp_accounts").select("access_token").eq("user_id", input.userId).eq("waba_id", numero.waba_id).maybeSingle<{ access_token: string }>();
    if (!conta?.access_token) return;
    await enviarModelo(numero.phone_number_id, conta.access_token, numeros, [nome, contato], dividirDetalhes(detalhes));
  } catch (e) {
    console.error("notificacao direct", e instanceof Error ? e.message : e);
  }
}

/** Depois deste tempo, uma nova transferência ou conclusão é outro acontecimento e avisa de novo. */
const REPETIR_APOS_MS = { transbordo: 10 * 60_000, completo: SILENCIO_IA_MS };

/**
 * Envia a notificação de fim de atendimento uma vez por acontecimento: a mesma transferência ou conclusão não repete,
 * e uma nova, em outro momento, avisa de novo.
 * Nunca lança erro: falhas não podem atrapalhar o atendimento do cliente.
 */
export async function notificarAtendimento(
  chatDb: ChatDb,
  input: {
    tipo: TipoNotificacao;
    userId: string;
    agentId: string;
    conversationId: string;
    contactWaId: string;
    phoneNumberId: string;
    accessToken: string;
    apiKey: string;
    historico: Msg[];
    motivo?: string;
    /** Assistente confirmou o fim do roteiro: dispensa a checagem de campos de captura. */
    concluido?: boolean;
  },
) {
  try {
    const { data: cfg, error } = await chatDb
      .from("whatsapp_ai_agents")
      .select("name, capture_fields, notificar_whatsapp, notificar_whatsapp_numeros, notificar_email, notificar_emails")
      .eq("id", input.agentId)
      .eq("user_id", input.userId)
      .maybeSingle<{ name: string | null; capture_fields: string[] | null; notificar_whatsapp: boolean | null; notificar_whatsapp_numeros: string[] | null; notificar_email: boolean | null; notificar_emails: string[] | null }>();
    if (error || !cfg) return;
    const numeros = cfg.notificar_whatsapp ? (cfg.notificar_whatsapp_numeros ?? []) : [];
    const emails = cfg.notificar_email ? (cfg.notificar_emails ?? []) : [];
    if (!numeros.length && !emails.length) return;

    const { data: conv } = await chatDb
      .from("whatsapp_conversas")
      .select("dados_capturados, contato_nome")
      .eq("id", input.conversationId)
      .maybeSingle<{ dados_capturados: Record<string, string> | null; contato_nome: string | null }>();
    if (input.tipo === "completo" && !input.concluido && !atendimentoCompleto(cfg.capture_fields ?? [], conv?.dados_capturados)) return;

    // Marca antes de enviar: só a primeira chamada deste acontecimento segue.
    // Dados completos (sem conclusão da IA) são conferidos a cada mensagem: avisam só uma vez por atendimento.
    const coluna = input.tipo === "completo" ? "notificado_completo_em" : "notificado_transbordo_em";
    const marca = new Date().toISOString();
    const marcar = chatDb
      .from("whatsapp_ai_conversation_controls")
      .update({ [coluna]: marca })
      .eq("user_id", input.userId)
      .eq("conversation_id", input.conversationId);
    const { data: marcado, error: marcaErro } = await (input.tipo === "transbordo" || input.concluido
      ? marcar.or(`${coluna}.is.null,${coluna}.lt."${new Date(Date.now() - REPETIR_APOS_MS[input.tipo]).toISOString()}"`)
      : marcar.is(coluna, null)
    ).select("conversation_id");
    if (marcaErro) {
      console.warn("notificacao: rode docs/migrations/20261110_notificacoes_atendimento.sql", marcaErro.message);
      return;
    }
    if (!marcado?.length) {
      // Sem linha de controle ainda: cria já marcada (se outra chamada criou antes, ignora).
      const ins = await chatDb.from("whatsapp_ai_conversation_controls").insert({ user_id: input.userId, conversation_id: input.conversationId, [coluna]: marca });
      if (ins.error) return;
    }

    // Concluído: envia exatamente o bloco final de dados que o atendente montou, sem resumir.
    const dadosFinais = input.tipo === "completo" ? dadosFinaisDoAtendente(input.historico) : null;
    const resumo = input.tipo === "transbordo"
      ? await resumirConversa(input.apiKey, input.historico, input.motivo ?? "Precisa de atendimento humano")
      : dadosFinais
        ? dadosFinais.join(" | ")
        : input.concluido
          ? await resumirConversa(input.apiKey, input.historico, "Lead concluiu o atendimento", "Liste, em uma única linha separada por \" | \", TODOS os dados que o cliente informou e todos os valores apresentados pelo atendente (números, valores, datas, escolhas), no formato \"Campo: valor\". Não resuma, não omita nenhum dado e copie os valores exatamente como aparecem na conversa.")
          : undefined;
    const { assunto } = montarMensagem({
      tipo: input.tipo,
      agente: cfg.name ?? "assistente",
      clienteNome: conv?.contato_nome ?? null,
      clienteTelefone: input.contactWaId,
      dados: conv?.dados_capturados ?? {},
      resumo,
    });

    const nome = limparVariavel((dadosFinais && nomeDosDados(dadosFinais)) || conv?.contato_nome?.trim() || "Não informado");
    const telefone = `+${input.contactWaId}`;
    const detalhes = detalhesNotificacao({ tipo: input.tipo, agente: cfg.name ?? "assistente", dados: conv?.dados_capturados ?? {}, resumo });
    const entregues = await enviarEmails(emails, { assunto, cliente: nome, contato: telefone, detalhes }, `${input.conversationId}-${input.tipo}-${marca}`)
      + await enviarModelo(input.phoneNumberId, input.accessToken, numeros, [nome, telefone], dividirDetalhes(detalhes));
    if (!entregues) {
      // Ninguém recebeu: desfaz a marca para o próximo aviso não ser descartado.
      await chatDb.from("whatsapp_ai_conversation_controls").update({ [coluna]: null })
        .eq("user_id", input.userId).eq("conversation_id", input.conversationId).eq(coluna, marca);
    }
  } catch (e) {
    console.error("notificacao atendimento", e instanceof Error ? e.message : e);
  }
}

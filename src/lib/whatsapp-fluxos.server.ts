// Motor dos Fluxos do WhatsApp: roda antes da IA, guarda o bloco atual por conversa.
import type { FluxoDefinicao, FluxoNo } from "@/lib/whatsapp-fluxos";

const GRAPH = "https://graph.facebook.com/v26.0";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

async function getDb(): Promise<Db> {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  return chatDb;
}

type Ctx = {
  db: Db;
  userId: string;
  conversaId: string;
  phoneNumberId: string;
  contatoWaId: string;
  token: string;
};

async function tokenDoNumero(db: Db, userId: string, phoneNumberId: string) {
  const { data: numero } = await db
    .from("whatsapp_numeros")
    .select("waba_id")
    .eq("phone_number_id", phoneNumberId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!numero) return null;
  const { data: conta } = await db
    .from("whatsapp_accounts")
    .select("access_token")
    .eq("user_id", userId)
    .eq("waba_id", numero.waba_id)
    .maybeSingle();
  return (conta?.access_token as string | undefined) ?? null;
}

export async function enviarTextoFluxo(ctx: Ctx, texto: string) {
  const res = await fetch(`${GRAPH}/${ctx.phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${ctx.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: ctx.contatoWaId, type: "text", text: { body: texto } }),
  });
  const json = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string } };
  if (!res.ok) throw new Error(json.error?.message ?? "A Meta recusou a mensagem do fluxo.");
  const agora = new Date().toISOString();
  await ctx.db.from("whatsapp_mensagens").insert({
    conversa_id: ctx.conversaId,
    user_id: ctx.userId,
    wa_message_id: json.messages?.[0]?.id ?? null,
    direcao: "saida",
    tipo: "text",
    texto,
    status: "enviada",
    criado_em: agora,
  });
  await ctx.db.from("whatsapp_conversas").update({ ultima_mensagem: texto, ultima_em: agora }).eq("id", ctx.conversaId);
}

function proximo(def: FluxoDefinicao, deId: string, handle?: string | null) {
  const e = def.edges.find((x) => x.source === deId && (handle ? x.sourceHandle === handle : !x.sourceHandle || x.sourceHandle === "out"));
  return e ? def.nodes.find((n) => n.id === e.target) ?? null : null;
}

function textoMenu(no: Extract<FluxoNo, { type: "menu" }>) {
  const linhas = no.data.opcoes.map((o, i) => `${i + 1} - ${o.rotulo}`);
  return [no.data.pergunta.trim(), "", ...linhas].join("\n").trim();
}

async function atribuir(ctx: Ctx, execId: string, membroId: string) {
  const { data: membro } = await ctx.db
    .from("equipe_membros")
    .select("id, nome, funcao")
    .eq("id", membroId)
    .eq("owner_id", ctx.userId)
    .maybeSingle();
  await ctx.db.from("whatsapp_ai_conversation_controls").upsert({
    user_id: ctx.userId,
    conversation_id: ctx.conversaId,
    manual_takeover: true,
    atendente_membro_id: membro?.id ?? null,
  });
  await ctx.db
    .from("whatsapp_fluxo_execucoes")
    .update({ status: "atribuido", membro_id: membro?.id ?? null, no_atual: null, atualizado_em: new Date().toISOString() })
    .eq("id", execId);
  if (membro) await enviarTextoFluxo(ctx, `Certo! Você será atendido(a) por ${membro.nome} — ${membro.funcao}.`);
}

async function finalizar(ctx: Ctx, execId: string) {
  await ctx.db
    .from("whatsapp_fluxo_execucoes")
    .update({ status: "finalizado", no_atual: null, atualizado_em: new Date().toISOString() })
    .eq("id", execId);
}

/** Percorre blocos a partir de `no` até precisar de resposta do cliente ou acabar. */
async function andar(ctx: Ctx, def: FluxoDefinicao, execId: string, no: FluxoNo | null, membroId: string | null) {
  let atual = no;
  for (let passos = 0; atual && passos < 30; passos += 1) {
    if (atual.type === "inicio") {
      atual = proximo(def, atual.id);
      continue;
    }
    if (atual.type === "mensagem") {
      if (atual.data.texto.trim()) await enviarTextoFluxo(ctx, atual.data.texto.trim());
      atual = proximo(def, atual.id);
      continue;
    }
    const aguardando = atual.type === "avaliacao" ? "aguardando_avaliacao" : "ativo";
    const texto =
      atual.type === "menu"
        ? textoMenu(atual)
        : atual.type === "ia"
          ? atual.data.pergunta.trim() || "Conte em poucas palavras o que você precisa, para eu te direcionar ao atendente certo."
          : `${atual.data.mensagem.trim() || "Como você avalia o atendimento?"}\n\nResponda com uma nota de 1 a 10.`;
    await enviarTextoFluxo(ctx, texto);
    await ctx.db
      .from("whatsapp_fluxo_execucoes")
      .update({ no_atual: atual.id, status: aguardando, membro_id: membroId, atualizado_em: new Date().toISOString() })
      .eq("id", execId);
    return;
  }
  await finalizar(ctx, execId);
}

async function escolherComIa(ctx: Ctx, pedido: string): Promise<string | null> {
  const { data: cred } = await ctx.db
    .from("whatsapp_ai_credentials")
    .select("gemini_api_key_ciphertext")
    .eq("user_id", ctx.userId)
    .maybeSingle();
  const { data: membros } = await ctx.db
    .from("equipe_membros")
    .select("id, nome, funcao")
    .eq("owner_id", ctx.userId)
    .eq("ativo", true);
  const lista = (membros ?? []) as { id: string; nome: string; funcao: string }[];
  if (!cred || lista.length === 0) return null;
  const { decryptApiKey } = await import("@/lib/whatsapp-ai.server");
  const apiKey = await decryptApiKey(cred.gemini_api_key_ciphertext);
  const prompt = [
    "Você direciona clientes de WhatsApp para o atendente mais adequado.",
    "Atendentes disponíveis (id | nome | função):",
    ...lista.map((m) => `${m.id} | ${m.nome} | ${m.funcao}`),
    "",
    `Pedido do cliente: """${pedido.slice(0, 2000)}"""`,
    "Responda somente com o id do atendente mais adequado.",
  ].join("\n");
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 100 } }),
  });
  const json = (await res.json().catch(() => ({}))) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const txt = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  return lista.find((m) => txt.includes(m.id))?.id ?? null;
}

/**
 * Processa uma mensagem recebida. Retorna true quando o fluxo cuidou dela
 * (a IA não deve responder).
 */
export async function processarFluxoWhatsapp(input: {
  userId: string;
  conversaId: string;
  phoneNumberId: string;
  contatoWaId: string;
  texto: string;
  waMessageId: string;
}): Promise<boolean> {
  const db = await getDb();
  const { data: ultima, error } = await db
    .from("whatsapp_fluxo_execucoes")
    .select("id, fluxo_id, no_atual, status, membro_id, ultimo_wa_message_id")
    .eq("conversa_id", input.conversaId)
    .eq("user_id", input.userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return false; // tabelas ainda não criadas

  if (ultima && (ultima.status === "atribuido" || ultima.status === "finalizado")) return false;
  if (ultima?.ultimo_wa_message_id === input.waMessageId) return true;

  const token = await tokenDoNumero(db, input.userId, input.phoneNumberId);
  if (!token) return false;
  const ctx: Ctx = { db, userId: input.userId, conversaId: input.conversaId, phoneNumberId: input.phoneNumberId, contatoWaId: input.contatoWaId, token };

  // Execução em andamento
  if (ultima && (ultima.status === "ativo" || ultima.status === "aguardando_avaliacao")) {
    await db.from("whatsapp_fluxo_execucoes").update({ ultimo_wa_message_id: input.waMessageId }).eq("id", ultima.id);
    const { data: fluxo } = await db.from("whatsapp_fluxos").select("definicao").eq("id", ultima.fluxo_id).maybeSingle();
    const def = (fluxo?.definicao ?? { nodes: [], edges: [] }) as FluxoDefinicao;
    const no = def.nodes.find((n) => n.id === ultima.no_atual) ?? null;

    if (ultima.status === "aguardando_avaliacao") {
      const nota = Number((input.texto.match(/\b(10|[1-9])\b/) ?? [])[1]);
      if (!nota) {
        await enviarTextoFluxo(ctx, "Por favor, responda com uma nota de 1 a 10.");
        return true;
      }
      await db.from("whatsapp_avaliacoes").insert({
        user_id: input.userId,
        conversa_id: input.conversaId,
        membro_id: ultima.membro_id,
        nota,
        comentario: input.texto.slice(0, 500),
      });
      await enviarTextoFluxo(ctx, "Obrigado pela sua avaliação! 💙");
      if (!no) {
        await db.from("whatsapp_fluxo_execucoes").update({ status: "encerrado", no_atual: null }).eq("id", ultima.id);
        return true;
      }
      await andar(ctx, def, ultima.id, proximo(def, no.id), ultima.membro_id);
      return true;
    }

    if (!no) {
      await finalizar(ctx, ultima.id);
      return false;
    }
    if (no.type === "menu") {
      const t = input.texto.trim().toLowerCase();
      const idx = Number(t.match(/^\d+/)?.[0] ?? NaN) - 1;
      const opcao = no.data.opcoes[idx] ?? no.data.opcoes.find((o) => o.rotulo.trim().toLowerCase() === t);
      if (!opcao) {
        await enviarTextoFluxo(ctx, `Não entendi. ${textoMenu(no)}`);
        return true;
      }
      if (opcao.membroId) await atribuir(ctx, ultima.id, opcao.membroId);
      else await andar(ctx, def, ultima.id, proximo(def, no.id, `op-${opcao.id}`), ultima.membro_id);
      return true;
    }
    if (no.type === "ia") {
      const membroId = await escolherComIa(ctx, input.texto).catch(() => null);
      if (membroId) await atribuir(ctx, ultima.id, membroId);
      else await andar(ctx, def, ultima.id, proximo(def, no.id), ultima.membro_id);
      return true;
    }
    await andar(ctx, def, ultima.id, proximo(def, no.id), ultima.membro_id);
    return true;
  }

  // Nova execução (primeira vez ou depois de "Encerrar atendimento")
  const { data: fluxos } = await db
    .from("whatsapp_fluxos")
    .select("id, definicao")
    .eq("user_id", input.userId)
    .eq("ativo", true)
    .contains("numeros", [input.phoneNumberId])
    .order("atualizado_em", { ascending: false })
    .limit(1);
  const fluxo = fluxos?.[0];
  if (!fluxo) return false;
  const def = fluxo.definicao as FluxoDefinicao;
  const inicio = def.nodes.find((n) => n.type === "inicio");
  if (!inicio || !proximo(def, inicio.id)) return false;

  const { data: exec, error: execErr } = await db
    .from("whatsapp_fluxo_execucoes")
    .insert({ user_id: input.userId, fluxo_id: fluxo.id, conversa_id: input.conversaId, status: "ativo", ultimo_wa_message_id: input.waMessageId })
    .select("id")
    .single();
  if (execErr || !exec) return false;
  // IA pausada continua pausada: só volta ao finalizar o atendimento ou após 12h sem mensagens.
  const { data: pausa } = await db
    .from("whatsapp_ai_conversation_controls")
    .select("manual_takeover")
    .eq("user_id", input.userId)
    .eq("conversation_id", input.conversaId)
    .maybeSingle();
  if (!pausa?.manual_takeover) {
    await db.from("whatsapp_ai_conversation_controls").upsert({
      user_id: input.userId,
      conversation_id: input.conversaId,
      manual_takeover: false,
      atendente_membro_id: null,
    });
  }
  await andar(ctx, def, exec.id, inicio, null);
  return true;
}

/**
 * Chamado ao encerrar o atendimento: libera o fluxo para recomeçar e,
 * se o fluxo tiver bloco de Avaliação e houver atendente, pede a nota.
 * Retorna true se a avaliação foi enviada.
 */
export async function encerrarFluxoWhatsapp(input: {
  userId: string;
  conversaId: string;
  phoneNumberId: string;
  contatoWaId: string;
  token: string;
}): Promise<boolean> {
  const db = await getDb();
  const { data: ultima, error } = await db
    .from("whatsapp_fluxo_execucoes")
    .select("id, fluxo_id, membro_id, status")
    .eq("conversa_id", input.conversaId)
    .eq("user_id", input.userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !ultima) return false;
  const { data: controle } = await db
    .from("whatsapp_ai_conversation_controls")
    .select("atendente_membro_id")
    .eq("conversation_id", input.conversaId)
    .eq("user_id", input.userId)
    .maybeSingle();
  const membroId = (controle?.atendente_membro_id as string | null) ?? ultima.membro_id;
  const { data: fluxo } = await db.from("whatsapp_fluxos").select("definicao").eq("id", ultima.fluxo_id).maybeSingle();
  const def = (fluxo?.definicao ?? { nodes: [], edges: [] }) as FluxoDefinicao;
  const aval = def.nodes.find((n) => n.type === "avaliacao") as Extract<FluxoNo, { type: "avaliacao" }> | undefined;

  if (aval && membroId) {
    const ctx: Ctx = { db, ...input };
    await enviarTextoFluxo(ctx, `${aval.data.mensagem.trim() || "Como você avalia o atendimento?"}\n\nResponda com uma nota de 1 a 10.`);
    await db
      .from("whatsapp_fluxo_execucoes")
      .update({ status: "aguardando_avaliacao", no_atual: null, membro_id: membroId })
      .eq("id", ultima.id);
    return true;
  }
  await db.from("whatsapp_fluxo_execucoes").update({ status: "encerrado", no_atual: null }).eq("id", ultima.id);
  return false;
}

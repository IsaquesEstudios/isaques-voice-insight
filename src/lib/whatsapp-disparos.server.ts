// Lógica de envio de campanhas e lembretes do WhatsApp (uso exclusivo no servidor).
const GRAPH = "https://graph.facebook.com/v26.0";

export type HeaderMidia = { tipo: "image" | "video" | "document"; link: string } | null;

export type ComponentesCampanha = {
  header?: HeaderMidia;
  headerTexto?: string[];
  colunas?: string[]; // nomes das colunas do CSV usadas em cada variável do corpo
  recorrencia?: "unico" | "diario" | "semanal" | "mensal";
  /** Dia escolhido no lembrete mensal: dia 31 vira 28 em fevereiro e volta a 31 em março. */
  diaMes?: number;
};

/** Falha passageira (banco fora do ar): a próxima rodada tenta de novo, sem encerrar o envio. */
export class FalhaTemporaria extends Error {}

/** Envio reservado há mais tempo que isto foi interrompido no meio; não é repetido para não duplicar. */
const RESERVA_MS = 10 * 60_000;
const NAO_CONFIRMADO = "Não foi possível confirmar se a mensagem saiu. Confira a conversa antes de enviar de novo.";

const FUSO_MS = 3 * 3600_000; // Horário de Brasília (sem horário de verão).
const diaDoMes = (iso: string) => new Date(Date.parse(iso) - FUSO_MS).getUTCDate();

/** Próxima data de um lembrete recorrente, sempre no futuro e no mesmo horário de Brasília. */
export function proximaData(atual: string, recorrencia: string, diaMes = diaDoMes(atual), agora = Date.now()) {
  const d = new Date(Date.parse(atual) - FUSO_MS);
  do {
    if (recorrencia === "diario") d.setUTCDate(d.getUTCDate() + 1);
    else if (recorrencia === "semanal") d.setUTCDate(d.getUTCDate() + 7);
    else {
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() + 1);
      const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
      d.setUTCDate(Math.min(diaMes, ultimo));
    }
  } while (d.getTime() + FUSO_MS <= agora);
  return new Date(d.getTime() + FUSO_MS).toISOString();
}

export type EnvioResultado = { ok: true; waMessageId: string | null } | { ok: false; erro: string };

/** Descobre o token da Meta para um número do usuário. */
export async function tokenDoNumero(userId: string, phoneNumberId: string) {
  // Campanhas e lembretes só saem para conta com assinatura ou cortesia.
  const { automacaoLiberada } = await import("./acesso.server");
  if (!(await automacaoLiberada(userId))) throw new Error("Assinatura inativa: assine o plano para voltar a enviar.");
  const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");
  const { data: numero, error: erroNumero } = await supabaseAdmin
    .from("whatsapp_numeros")
    .select("waba_id")
    .eq("phone_number_id", phoneNumberId)
    .eq("user_id", userId)
    .maybeSingle();
  if (erroNumero) throw new FalhaTemporaria("Não foi possível consultar o número agora.");
  if (!numero) throw new Error("Número não está mais conectado.");
  const { data: conta, error: erroConta } = await supabaseAdmin
    .from("whatsapp_accounts")
    .select("access_token")
    .eq("user_id", userId)
    .eq("waba_id", numero.waba_id)
    .maybeSingle();
  if (erroConta) throw new FalhaTemporaria("Não foi possível consultar a conexão do WhatsApp agora.");
  if (!conta?.access_token) {
    throw new Error("A autorização da Meta expirou. Conecte o WhatsApp novamente.");
  }
  return { token: conta.access_token, wabaId: numero.waba_id as string };
}

function montarComponentes(componentes: ComponentesCampanha, variaveis: string[]) {
  const lista: Record<string, unknown>[] = [];
  const header = componentes.header;
  if (header?.link) {
    lista.push({
      type: "header",
      parameters: [{ type: header.tipo, [header.tipo]: { link: header.link } }],
    });
  } else if (componentes.headerTexto?.length) {
    lista.push({
      type: "header",
      parameters: componentes.headerTexto.map((texto) => ({ type: "text", text: texto })),
    });
  }
  if (variaveis.length > 0) {
    lista.push({
      type: "body",
      parameters: variaveis.map((valor) => ({ type: "text", text: valor || "-" })),
    });
  }
  return lista;
}

/** Envia uma mensagem de template para um contato. */
export async function enviarTemplate(params: {
  token: string;
  phoneNumberId: string;
  telefone: string;
  templateName: string;
  templateLang: string;
  componentes: ComponentesCampanha;
  variaveis: string[];
}): Promise<EnvioResultado> {
  const body = {
    messaging_product: "whatsapp",
    to: params.telefone,
    type: "template",
    template: {
      name: params.templateName,
      language: { code: params.templateLang },
      components: montarComponentes(params.componentes, params.variaveis),
    },
  };
  let res: Response;
  let json: { messages?: { id: string }[]; error?: { message?: string; code?: number } };
  try {
    res = await fetch(`${GRAPH}/${params.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${params.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    json = await res.json();
  } catch {
    return { ok: false, erro: NAO_CONFIRMADO };
  }
  if (!res.ok) {
    const codigo = json.error?.code ? ` (código ${json.error.code})` : "";
    return { ok: false, erro: `${json.error?.message ?? "A Meta recusou o envio."}${codigo}` };
  }
  return { ok: true, waMessageId: json.messages?.[0]?.id ?? null };
}

/** Busca o texto do modelo na Meta (cabeçalho, corpo e rodapé). */
export async function buscarTextoTemplate(token: string, wabaId: string, nome: string, idioma: string) {
  try {
    const url = `${GRAPH}/${wabaId}/message_templates?name=${encodeURIComponent(nome)}&fields=name,language,components&limit=50`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: { name: string; language: string; components?: { type: string; format?: string; text?: string }[] }[];
    };
    const lista = (json.data ?? []).filter((t) => t.name === nome);
    const t = lista.find((x) => x.language === idioma) ?? lista[0];
    if (!t) return null;
    const pegar = (tipo: string) => t.components?.find((c) => c.type === tipo && c.text)?.text ?? "";
    return { header: pegar("HEADER"), body: pegar("BODY"), footer: pegar("FOOTER") };
  } catch {
    return null;
  }
}

/** Monta o texto final do modelo com as variáveis do contato. */
export function preencherTemplate(
  modelo: { header: string; body: string; footer: string } | null,
  nome: string,
  body: string[],
  headerTexto: string[] = [],
) {
  if (!modelo || !modelo.body) return `[modelo ${nome}]`;
  const trocar = (texto: string, valores: string[]) =>
    texto.replace(/\{\{(\d+)\}\}/g, (m, n) => valores[Number(n) - 1] ?? m);
  return [
    modelo.header ? `*${trocar(modelo.header, headerTexto)}*` : "",
    trocar(modelo.body, body),
    modelo.footer ? `_${modelo.footer}_` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Registra o envio no histórico de conversas, para a resposta cair no chat. */
export async function registrarNoChat(params: {
  userId: string;
  phoneNumberId: string;
  telefone: string;
  nome: string | null;
  texto: string;
  waMessageId: string | null;
}) {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  try {
    const { data: existente } = await chatDb
      .from("whatsapp_conversas")
      .select("id")
      .eq("user_id", params.userId)
      .eq("phone_number_id", params.phoneNumberId)
      .eq("contato_wa_id", params.telefone)
      .maybeSingle<{ id: string }>();

    let conversaId = existente?.id ?? null;
    const agora = new Date().toISOString();
    if (conversaId) {
      await chatDb
        .from("whatsapp_conversas")
        .update({ ultima_mensagem: params.texto, ultima_em: agora })
        .eq("id", conversaId);
    } else {
      const { data: criada } = await chatDb
        .from("whatsapp_conversas")
        .insert({
          user_id: params.userId,
          phone_number_id: params.phoneNumberId,
          contato_wa_id: params.telefone,
          contato_nome: params.nome,
          ultima_mensagem: params.texto,
          ultima_em: agora,
          nao_lidas: 0,
        })
        .select("id")
        .maybeSingle<{ id: string }>();
      conversaId = criada?.id ?? null;
    }
    if (!conversaId) return;
    await chatDb.from("whatsapp_mensagens").insert({
      conversa_id: conversaId,
      user_id: params.userId,
      wa_message_id: params.waMessageId,
      direcao: "saida",
      tipo: "template",
      texto: params.texto,
      status: "enviada",
    });
  } catch {
    // histórico é complementar: falha aqui não interrompe o disparo
  }
}

const espera = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type ContatoCampanha = {
  id: string;
  nome: string | null;
  telefone: string;
  variaveis: string[] | { body: string[]; headerTexto: string[] } | null;
};

/** Envia os contatos pendentes de uma campanha (em lotes, para respeitar limites da Meta). */
export async function processarCampanha(campanhaId: string, limite = 50) {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const nada = { enviados: 0, falhas: 0, restantes: 0 };
  // Campanha concluída não reabre, e uma ainda "preparando" espera a lista de contatos ficar completa.
  const { data: campanha } = await chatDb
    .from("whatsapp_campanhas")
    .update({ status: "enviando", erro: null, updated_at: new Date().toISOString() })
    .eq("id", campanhaId)
    .in("status", ["agendada", "enviando", "falhou"])
    .select("id, user_id, nome, phone_number_id, template_name, template_lang, componentes, total")
    .maybeSingle<{
      id: string;
      user_id: string;
      nome: string;
      phone_number_id: string;
      template_name: string;
      template_lang: string;
      componentes: ComponentesCampanha | null;
      total: number;
    }>();
  if (!campanha) return nada;

  let token: string;
  let wabaId: string;
  try {
    ({ token, wabaId } = await tokenDoNumero(campanha.user_id, campanha.phone_number_id));
  } catch (erro) {
    if (erro instanceof FalhaTemporaria) return nada;
    await chatDb
      .from("whatsapp_campanhas")
      .update({ status: "falhou", erro: (erro as Error).message })
      .eq("id", campanha.id);
    return nada;
  }

  // Envio interrompido no meio (servidor reiniciou): não sabemos se saiu, então não repete.
  await chatDb
    .from("whatsapp_campanha_contatos")
    .update({ status: "falhou", erro: NAO_CONFIRMADO })
    .eq("campanha_id", campanha.id)
    .eq("status", "enviando")
    .lt("enviado_em", new Date(Date.now() - RESERVA_MS).toISOString());

  const { data: contatos, error: erroContatos } = await chatDb
    .from("whatsapp_campanha_contatos")
    .select("id, nome, telefone, variaveis")
    .eq("campanha_id", campanha.id)
    .eq("status", "pendente")
    .order("created_at", { ascending: true })
    .limit(limite);
  if (erroContatos) return nada;

  const modeloTexto = (contatos ?? []).length
    ? await buscarTextoTemplate(token, wabaId, campanha.template_name, campanha.template_lang)
    : null;
  let enviados = 0;
  let falhas = 0;
  for (const contato of (contatos ?? []) as ContatoCampanha[]) {
    // Reserva o contato antes de enviar: duas rodadas ao mesmo tempo nunca mandam para a mesma pessoa.
    const { data: reservado } = await chatDb
      .from("whatsapp_campanha_contatos")
      .update({ status: "enviando", enviado_em: new Date().toISOString() })
      .eq("id", contato.id)
      .eq("status", "pendente")
      .select("id")
      .maybeSingle<{ id: string }>();
    if (!reservado) continue;
    const valores = Array.isArray(contato.variaveis)
      ? { body: contato.variaveis, headerTexto: [] }
      : contato.variaveis ?? { body: [], headerTexto: [] };
    const resultado = await enviarTemplate({
      token,
      phoneNumberId: campanha.phone_number_id,
      telefone: contato.telefone,
      templateName: campanha.template_name,
      templateLang: campanha.template_lang,
      componentes: { ...campanha.componentes, headerTexto: valores.headerTexto },
      variaveis: valores.body,
    });
    if (resultado.ok) {
      enviados += 1;
      await chatDb
        .from("whatsapp_campanha_contatos")
        .update({
          status: "enviado",
          wa_message_id: resultado.waMessageId,
          erro: null,
          enviado_em: new Date().toISOString(),
        })
        .eq("id", contato.id);
      await registrarNoChat({
        userId: campanha.user_id,
        phoneNumberId: campanha.phone_number_id,
        telefone: contato.telefone,
        nome: contato.nome,
        texto: preencherTemplate(modeloTexto, campanha.template_name, valores.body, valores.headerTexto),
        waMessageId: resultado.waMessageId,
      });
    } else {
      falhas += 1;
      await chatDb
        .from("whatsapp_campanha_contatos")
        .update({ status: "falhou", erro: resultado.erro, enviado_em: null })
        .eq("id", contato.id);
    }
    await espera(350);
  }

  // Totais contados na lista, para rodadas simultâneas não sobrescreverem uma à outra.
  const contar = async (status: string[]) => {
    const { count, error } = await chatDb
      .from("whatsapp_campanha_contatos")
      .select("id", { count: "exact", head: true })
      .eq("campanha_id", campanha.id)
      .in("status", status);
    return error ? null : count ?? 0;
  };
  const [restantes, totalEnviados, totalFalhas] = await Promise.all([
    contar(["pendente", "enviando"]),
    contar(["enviado"]),
    contar(["falhou"]),
  ]);
  if (restantes === null || totalEnviados === null || totalFalhas === null) return { enviados, falhas, restantes: 0 };
  await chatDb
    .from("whatsapp_campanhas")
    .update({ enviados: totalEnviados, falhas: totalFalhas })
    .eq("id", campanha.id);
  if (restantes > 0) return { enviados, falhas, restantes };

  // Só uma rodada consegue concluir, e só ela agenda a próxima repetição.
  const { data: concluida } = await chatDb
    .from("whatsapp_campanhas")
    .update({ status: "concluida" })
    .eq("id", campanha.id)
    .eq("status", "enviando")
    .select("id")
    .maybeSingle<{ id: string }>();
  const repetirDias = Number((campanha.componentes as { repetirDias?: number } | null)?.repetirDias ?? 0);
  if (concluida && repetirDias > 0 && totalEnviados + totalFalhas > 0) await repetirCampanha(campanha, repetirDias);

  return { enviados, falhas, restantes };
}

export type NovoContato = { nome: string | null; telefone: string; variaveis: unknown };

/** Grava a lista em blocos e só então libera a campanha; se algo falhar, nada fica pela metade. */
export async function gravarContatos(campanhaId: string, userId: string, contatos: NovoContato[], status: "agendada" | "enviando") {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  let falha: string | null = null;
  for (let i = 0; i < contatos.length && !falha; i += 500) {
    const { error } = await chatDb.from("whatsapp_campanha_contatos").insert(
      contatos.slice(i, i + 500).map((c) => ({ ...c, campanha_id: campanhaId, user_id: userId, status: "pendente" })) as never,
    );
    falha = error?.message ?? null;
  }
  if (!falha) falha = (await chatDb.from("whatsapp_campanhas").update({ status }).eq("id", campanhaId)).error?.message ?? null;
  if (!falha) return;
  await chatDb.from("whatsapp_campanha_contatos").delete().eq("campanha_id", campanhaId);
  await chatDb.from("whatsapp_campanhas").delete().eq("id", campanhaId);
  throw new Error(`Não foi possível gravar os contatos da campanha: ${falha}`);
}

/** Campanha recorrente: agenda a próxima rodada com os mesmos contatos. */
async function repetirCampanha(
  campanha: { id: string; user_id: string; nome: string; phone_number_id: string; template_name: string; template_lang: string; componentes: ComponentesCampanha | null; total: number },
  dias: number,
) {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  try {
    // O banco devolve no máximo 1.000 linhas por leitura: busca a lista inteira em páginas.
    const todos: NovoContato[] = [];
    for (let de = 0; ; de += 1000) {
      const { data, error } = await chatDb
        .from("whatsapp_campanha_contatos")
        .select("nome, telefone, variaveis")
        .eq("campanha_id", campanha.id)
        .order("id", { ascending: true })
        .range(de, de + 999);
      if (error) throw new Error(error.message);
      todos.push(...((data ?? []) as NovoContato[]));
      if ((data ?? []).length < 1000) break;
    }
    const { data: nova, error } = await chatDb
      .from("whatsapp_campanhas")
      .insert({
        user_id: campanha.user_id,
        nome: campanha.nome,
        phone_number_id: campanha.phone_number_id,
        template_name: campanha.template_name,
        template_lang: campanha.template_lang,
        componentes: campanha.componentes,
        status: "preparando",
        agendada_para: new Date(Date.now() + dias * 86_400_000).toISOString(),
        total: todos.length,
      })
      .select("id")
      .maybeSingle<{ id: string }>();
    if (error || !nova) throw new Error(error?.message ?? "sem retorno");
    await gravarContatos(nova.id, campanha.user_id, todos, "agendada");
  } catch (e) {
    console.error("repetir campanha", e instanceof Error ? e.message : e);
    await chatDb
      .from("whatsapp_campanhas")
      .update({ erro: "A próxima repetição não foi agendada. Crie a campanha novamente." })
      .eq("id", campanha.id);
  }
}

/** Envia um lembrete agendado. */
export async function processarLembrete(lembreteId: string) {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const agora = new Date().toISOString();
  // Reserva: outra rodada (ou uma edição para o futuro) não envia o mesmo lembrete.
  const { data: lembrete } = await chatDb
    .from("whatsapp_lembretes")
    .update({ status: "enviando", updated_at: agora })
    .eq("id", lembreteId)
    .eq("status", "agendado")
    .lte("agendado_para", agora)
    .select(
      "id, user_id, nome, telefone, phone_number_id, template_name, template_lang, componentes, variaveis, agendado_para",
    )
    .maybeSingle<{
      id: string;
      user_id: string;
      nome: string | null;
      telefone: string;
      phone_number_id: string;
      template_name: string;
      template_lang: string;
      componentes: ComponentesCampanha | null;
      variaveis: string[] | null;
      agendado_para: string;
    }>();
  if (!lembrete) return;
  const concluir = (dados: Record<string, unknown>) =>
    chatDb.from("whatsapp_lembretes").update(dados as never).eq("id", lembrete.id).eq("status", "enviando");

  let token: string;
  let wabaId: string;
  try {
    ({ token, wabaId } = await tokenDoNumero(lembrete.user_id, lembrete.phone_number_id));
  } catch (erro) {
    if (erro instanceof FalhaTemporaria) await concluir({ status: "agendado" });
    else await concluir(depoisDoLembrete(lembrete, (erro as Error).message));
    return;
  }
  const resultado = await enviarTemplate({
    token,
    phoneNumberId: lembrete.phone_number_id,
    telefone: lembrete.telefone,
    templateName: lembrete.template_name,
    templateLang: lembrete.template_lang,
    componentes: lembrete.componentes ?? {},
    variaveis: lembrete.variaveis ?? [],
  });
  if (!resultado.ok) {
    await concluir(depoisDoLembrete(lembrete, resultado.erro));
    return;
  }
  await concluir({
    ...depoisDoLembrete(lembrete, null),
    wa_message_id: resultado.waMessageId,
    enviado_em: new Date().toISOString(),
  });
  await registrarNoChat({
    userId: lembrete.user_id,
    phoneNumberId: lembrete.phone_number_id,
    telefone: lembrete.telefone,
    nome: lembrete.nome,
    texto: preencherTemplate(
      await buscarTextoTemplate(token, wabaId, lembrete.template_name, lembrete.template_lang),
      lembrete.template_name,
      lembrete.variaveis ?? [],
      lembrete.componentes?.headerTexto ?? [],
    ),
    waMessageId: resultado.waMessageId,
  });
}

/** Único encerra; recorrente sempre segue para a próxima data, mesmo que esta vez tenha falhado. */
function depoisDoLembrete(l: { componentes: ComponentesCampanha | null; agendado_para: string }, erro: string | null) {
  const recorrencia = l.componentes?.recorrencia ?? "unico";
  if (recorrencia === "unico") return { status: erro ? "falhou" : "enviado", erro };
  const diaMes = l.componentes?.diaMes ?? diaDoMes(l.agendado_para);
  return {
    status: "agendado",
    erro,
    agendado_para: proximaData(l.agendado_para, recorrencia, diaMes),
    ...(recorrencia === "mensal" ? { componentes: { ...l.componentes, diaMes } } : {}),
  };
}

/** Roda tudo o que está vencido (campanhas agendadas/em andamento e lembretes). */
export async function processarPendentes() {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const agora = new Date().toISOString();

  // Só as que já podem sair: campanhas futuras não ocupam a vez de uma vencida.
  const { data: campanhas } = await chatDb
    .from("whatsapp_campanhas")
    .select("id")
    .in("status", ["agendada", "enviando"])
    .or(`status.eq.enviando,agendada_para.is.null,agendada_para.lte."${agora}"`)
    // A que recebeu atenção há mais tempo vai primeiro, para uma lista grande não segurar as outras.
    .order("updated_at", { ascending: true })
    .limit(10);
  for (const campanha of (campanhas ?? []) as { id: string }[]) await processarCampanha(campanha.id);

  // Lembrete interrompido no meio: não repete o envio desta vez.
  const { data: parados } = await chatDb
    .from("whatsapp_lembretes")
    .select("id, componentes, agendado_para")
    .eq("status", "enviando")
    .lt("updated_at", new Date(Date.now() - RESERVA_MS).toISOString())
    .limit(30);
  for (const l of (parados ?? []) as { id: string; componentes: ComponentesCampanha | null; agendado_para: string }[]) {
    await chatDb.from("whatsapp_lembretes").update(depoisDoLembrete(l, NAO_CONFIRMADO) as never).eq("id", l.id).eq("status", "enviando");
  }

  const { data: lembretes } = await chatDb
    .from("whatsapp_lembretes")
    .select("id")
    .eq("status", "agendado")
    .lte("agendado_para", agora)
    .order("agendado_para", { ascending: true })
    .limit(30);
  for (const lembrete of (lembretes ?? []) as { id: string }[]) await processarLembrete(lembrete.id);

  return { campanhas: (campanhas ?? []).length, lembretes: (lembretes ?? []).length };
}

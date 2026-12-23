import { createServerFn } from "@tanstack/react-start";
import { exigirPagina } from "@/lib/permissao-middleware";
import { correspondeFiltroConversa, normalizarBuscaConversa, validarArquivoWhatsapp, type FiltroConversa } from "@/lib/whatsapp-conversa-regras";
import { motivoFalhaWhatsapp } from "@/lib/whatsapp-erros";

// CONNECTED é o status operacional; VERIFIED sozinho confirma apenas a propriedade.
function numeroAtivo(n: { code_verification_status?: string; status?: string; platform_type?: string }) {
  // CONNECTED já significa funcionando (inclui coexistência com o WhatsApp Business no celular,
  // que vem como NOT_VERIFIED/SMB mesmo enviando e recebendo normalmente).
  return n.status === "CONNECTED";
}

function statusReal(n: { code_verification_status?: string; status?: string; platform_type?: string }) {
  if (numeroAtivo(n)) return "conectado";
  if (n.status === "OFFLINE" || n.status === "DISCONNECTED") return "offline";
  return "pendente";
}

const GRAPH = "https://graph.facebook.com/v26.0";

/** Lê quais contas comerciais o token pode administrar e para quais pode enviar mensagens. */
async function escoposDoToken(token: string, appId: string, appSecret: string) {
  try {
    const r = await fetch(
      `${GRAPH}/debug_token?input_token=${encodeURIComponent(token)}&access_token=${encodeURIComponent(`${appId}|${appSecret}`)}`
    );
    const j = (await r.json()) as {
      data?: { is_valid?: boolean; expires_at?: number; scopes?: string[]; granular_scopes?: { scope: string; target_ids?: string[] }[] };
    };
    const g = j.data?.granular_scopes ?? [];
    const alvo = (s: string) => g.find((x) => x.scope === s);
    const msg = alvo("whatsapp_business_messaging");
    return {
      lido: Boolean(r.ok && j.data),
      valido: j.data?.is_valid ?? false,
      expiraEm: j.data?.expires_at ?? 0,
      temEnvio: Boolean(msg) || (j.data?.scopes ?? []).includes("whatsapp_business_messaging"),
      // Sem target_ids a permissão vale para todas as contas autorizadas.
      messagingTodos: Boolean(msg && !msg.target_ids),
      messaging: msg?.target_ids ?? [],
      management: alvo("whatsapp_business_management")?.target_ids ?? [],
    };
  } catch {
    return { lido: false, valido: false, expiraEm: 0, temEnvio: false, messagingTodos: false, messaging: [] as string[], management: [] as string[] };
  }
}

/** Diagnóstico de envio de um número: permissão, conta comercial e status do número. */
export const diagnosticarEnvioWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp-numeros")])
  .inputValidator((input: { phoneNumberId: string }) => {
    if (!input?.phoneNumberId || !/^\d+$/.test(input.phoneNumberId)) throw new Error("Número inválido.");
    return input;
  })
  .handler(async ({ data, context }) => {
    const appId = process.env["META_APP_ID"];
    const appSecret = process.env["META_APP_SECRET"];
    if (!appId || !appSecret) throw new Error("A integração com a Meta ainda não está configurada.");
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data: numero } = await chatDb.from("whatsapp_numeros").select("waba_id")
      .eq("phone_number_id", data.phoneNumberId).eq("user_id", context.userId).maybeSingle();
    if (!numero) throw new Error("Número não encontrado.");
    const { data: conta } = await chatDb.from("whatsapp_accounts").select("access_token")
      .eq("user_id", context.userId).eq("waba_id", numero.waba_id).maybeSingle();
    const itens: { ok: boolean; titulo: string; detalhe: string }[] = [];
    if (!conta?.access_token) {
      itens.push({ ok: false, titulo: "Autorização da Meta", detalhe: "Não há autorização salva para a conta comercial deste número. Conecte o WhatsApp novamente." });
      return { itens };
    }
    const token = conta.access_token as string;
    const e = await escoposDoToken(token, appId, appSecret);
    itens.push(e.valido
      ? { ok: true, titulo: "Autorização da Meta", detalhe: "Válida." }
      : { ok: false, titulo: "Autorização da Meta", detalhe: "Expirada ou revogada. Conecte o WhatsApp novamente." });
    const podeEnviar = e.temEnvio && (e.messagingTodos || e.messaging.includes(numero.waba_id));
    itens.push(podeEnviar
      ? { ok: true, titulo: "Permissão de envio", detalhe: "A autorização permite enviar mensagens por esta conta comercial." }
      : { ok: false, titulo: "Permissão de envio", detalhe: e.temEnvio
          ? "A permissão de envio foi dada para outra conta comercial, não para a deste número. Conecte novamente escolhendo a conta correta."
          : "A autorização não tem permissão de envio de mensagens. Conecte novamente mantendo todas as permissões marcadas. Se persistir, o app da Meta precisa de acesso avançado à permissão de mensagens." });

    const wr = await fetch(`${GRAPH}/${numero.waba_id}?fields=name,account_review_status,business_verification_status`, { headers: { Authorization: `Bearer ${token}` } });
    const wj = (await wr.json().catch(() => ({}))) as { name?: string; account_review_status?: string; business_verification_status?: string; error?: { message?: string; code?: number } };
    if (!wr.ok) {
      itens.push({ ok: false, titulo: "Conta comercial", detalhe: `A Meta recusou a leitura da conta (código ${wj.error?.code ?? wr.status}). ${wj.error?.message ?? ""}`.trim() });
    } else {
      const revisao = wj.account_review_status;
      itens.push({ ok: revisao === "APPROVED", titulo: `Conta comercial${wj.name ? ` "${wj.name}"` : ""}`,
        detalhe: revisao === "APPROVED" ? "Aprovada pela Meta." : revisao === "REJECTED" ? "Reprovada ou restrita pela Meta. Veja o aviso no Gerenciador do WhatsApp e cadastre uma forma de pagamento." : "Em análise pela Meta." });
      if (wj.business_verification_status && wj.business_verification_status !== "verified") {
        itens.push({ ok: false, titulo: "Verificação da empresa", detalhe: "A empresa ainda não está verificada na Meta. Isso limita a quantidade de conversas iniciadas por você." });
      }
    }

    const pr = await fetch(`${GRAPH}/${data.phoneNumberId}?fields=status,quality_rating,platform_type,is_on_biz_app,messaging_limit_tier`, { headers: { Authorization: `Bearer ${token}` } });
    const pj = (await pr.json().catch(() => ({}))) as { status?: string; quality_rating?: string; platform_type?: string; is_on_biz_app?: boolean; error?: { message?: string; code?: number } };
    if (!pr.ok) {
      itens.push({ ok: false, titulo: "Número", detalhe: `A Meta recusou a leitura do número (código ${pj.error?.code ?? pr.status}). ${pj.error?.message ?? ""}`.trim() });
    } else {
      itens.push({ ok: pj.status === "CONNECTED", titulo: "Status do número",
        detalhe: `${pj.status === "CONNECTED" ? "Conectado" : `Não conectado (${pj.status ?? "desconhecido"})`} · ${pj.is_on_biz_app ? "coexistência com o app do celular" : "somente API"} · qualidade ${pj.quality_rating ?? "-"}.` });
      if (pj.quality_rating === "RED") itens.push({ ok: false, titulo: "Qualidade", detalhe: "Qualidade baixa: a Meta pode limitar os envios." });
    }

    // Teste real de permissão de envio sem mandar mensagem (destinatário inválido).
    const tr = await fetch(`${GRAPH}/${data.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: "0", type: "text", text: { body: "teste" } }),
    });
    const tj = (await tr.json().catch(() => ({}))) as { error?: { code?: number; message?: string } };
    const c = tj.error?.code;
    if (c === 10 || c === 200 || c === 190 || c === 131031 || c === 131042 || c === 368) {
      const motivos: Record<number, string> = {
        10: "O app não tem permissão de envio para este número.",
        200: "Permissão de envio negada pela Meta.",
        190: "A autorização expirou.",
        131031: "Conta comercial bloqueada pela Meta.",
        131042: "Problema de pagamento na conta comercial.",
        368: "Conta temporariamente bloqueada por violação de política.",
      };
      itens.push({ ok: false, titulo: "Teste de envio", detalhe: `${motivos[c]} (código ${c})` });
    } else {
      itens.push({ ok: true, titulo: "Teste de envio", detalhe: "A Meta aceitou a permissão de envio (teste feito sem enviar mensagem)." });
    }
    return { itens };
  });

/** Dados públicos necessários para abrir o Cadastro Incorporado da Meta. */
export const obterConfigWhatsapp = createServerFn({ method: "GET" })
  .middleware([exigirPagina("/whatsapp-numeros")])
  .handler(async () => {
    const appId = process.env["META_APP_ID"];
    const configId = process.env["META_WHATSAPP_CONFIG_ID"];
    return {
      appId: appId ?? null,
      configId: configId ?? null,
      configurado: Boolean(appId && configId && process.env["META_APP_SECRET"]),
    };
  });

export const listarNumerosWhatsapp = createServerFn({ method: "GET" })
  .middleware([exigirPagina(["/whatsapp-numeros", "/whatsapp", "/whatsapp-disparos", "/whatsapp-grupos", "/whatsapp-fluxos", "/whatsapp-templates", "/assistentes"])])
  .handler(async ({ context }) => {
    const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");
    const campos = "id, waba_id, phone_number_id, display_phone_number, verified_name, status, whatsapp_ai_agent_id";
    let { data, error } = await supabaseAdmin
      .from("whatsapp_numeros")
      .select(`${campos}, nome`)
      .eq("user_id", context.userId)
      .order("created_at", { ascending: true });
    // Mantém a lista disponível antes de aplicar a migração no banco externo.
    if (error && (error.code === "42703" || error.code === "PGRST204")) {
      const antigo = await supabaseAdmin.from("whatsapp_numeros").select(campos)
        .eq("user_id", context.userId).order("created_at", { ascending: true });
      data = antigo.data?.map((n) => ({ ...n, nome: null })) ?? null;
      error = antigo.error;
    }
    if (error) throw new Error(error.message);
    const lista = (data ?? []) as {
      id: string; waba_id: string; phone_number_id: string; display_phone_number: string | null;
      verified_name: string | null; status: string; whatsapp_ai_agent_id: string | null; nome?: string | null;
      verification_status?: string; activation_error?: string | null;
    }[];
    if (lista.length === 0) return lista;

    // Status sempre real: consulta a Meta a cada carregamento.
    const { data: contas } = await supabaseAdmin
      .from("whatsapp_accounts")
      .select("waba_id, access_token")
      .eq("user_id", context.userId);
    const reais = new Map<string, { status: string; verification_status?: string; activation_error: string | null }>();
    await Promise.all(((contas ?? []) as { waba_id: string; access_token: string | null }[]).map(async (c) => {
      if (!c.access_token) return;
      const token = c.access_token;
      try {
        const r = await fetch(
          `${GRAPH}/${c.waba_id}/phone_numbers?fields=id,code_verification_status,status,platform_type`,
          { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) },
        );
        if (!r.ok) return;
        const j = (await r.json()) as {
          data?: { id: string; code_verification_status?: string; status?: string; platform_type?: string }[];
        };
        await Promise.all((j.data ?? []).filter((n) => lista.some((local) => local.phone_number_id === n.id && local.waba_id === c.waba_id)).map(async (n) => {
          let activationError: string | null = null;
          // Coexistência não usa /register. Nunca registrar sem confirmação de propriedade.
          const pausa = pausaRegistro.get(n.id) ?? 0;
          if (!numeroAtivo(n) && n.code_verification_status === "VERIFIED" && n.platform_type === "CLOUD_API" && pausa < Date.now()) {
            try {
              const pin = String(crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000);
              const registro = await fetch(`${GRAPH}/${n.id}/register`, {
                method: "POST",
                headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
                body: JSON.stringify({ messaging_product: "whatsapp", pin }),
                signal: AbortSignal.timeout(10_000),
              });
              if (!registro.ok) throw await erroMeta(registro, "A Meta não concluiu a ativação automática.");
              const detalhe = await fetch(`${GRAPH}/${n.id}?fields=code_verification_status,status,platform_type`, {
                headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000),
              });
              if (!detalhe.ok) throw new Error("A ativação foi solicitada. Aguardando confirmação do status pela Meta.");
              Object.assign(n, await detalhe.json());
            } catch (erro) {
              // Evita novas tentativas automáticas (a Meta bloqueia com 133016).
              pausaRegistro.set(n.id, Date.now() + 60 * 60_000);
              activationError = erro instanceof Error ? erro.message : "Não foi possível concluir a ativação automática.";
            }
          }
          reais.set(n.id, { status: statusReal(n), verification_status: n.code_verification_status, activation_error: activationError });
        }));
      } catch {
        /* mantém o último status salvo */
      }
    }));
    await Promise.all(lista.map(async (n) => {
      const real = reais.get(n.phone_number_id);
      if (real) {
        n.verification_status = real.verification_status;
        n.activation_error = real.activation_error;
        if (real.status !== n.status) {
          n.status = real.status;
          await supabaseAdmin.from("whatsapp_numeros").update({ status: real.status }).eq("id", n.id).eq("user_id", context.userId);
        }
      }
    }));
    return lista;
  });

export const salvarNomeNumeroWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp-numeros")])
  .inputValidator((input: { id: string; nome: string }) => {
    if (!input?.id || typeof input.nome !== "string" || input.nome.trim().length > 100) {
      throw new Error("Informe um nome com até 100 caracteres.");
    }
    return { id: input.id, nome: input.nome.trim() || null };
  })
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { data: numero, error } = await chatDb.from("whatsapp_numeros")
      .update({ nome: data.nome }).eq("id", data.id).eq("user_id", context.userId)
      .select("id").maybeSingle();
    if (error) {
      if (error.code === "42703" || error.code === "PGRST204") {
        throw new Error("Aplique a atualização de nomes no banco externo antes de salvar.");
      }
      throw new Error("Não foi possível salvar o nome do número.");
    }
    if (!numero) throw new Error("Número não encontrado nesta conta.");
    return { ok: true };
  });

const pausaRegistro = new Map<string, number>();

/** Ativa (registra) um número já verificado que está offline na Meta. */
export const ativarNumeroWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp-numeros")])
  .inputValidator((input: { phoneNumberId: string; pin?: string }) => {
    if (!input?.phoneNumberId) throw new Error("Número inválido.");
    if (input.pin !== undefined && !/^\d{6}$/.test(input.pin)) throw new Error("O PIN precisa ter 6 dígitos.");
    return { phoneNumberId: input.phoneNumberId, pin: input.pin };
  })
  .handler(async ({ data, context }) => {
    const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");
    const { data: numero } = await supabaseAdmin
      .from("whatsapp_numeros")
      .select("waba_id")
      .eq("phone_number_id", data.phoneNumberId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!numero) throw new Error("Número não encontrado.");
    const token = await tokenDaConta(context.userId, numero.waba_id);
    const pin = data.pin ?? String(crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000);
    const res = await fetch(`${GRAPH}/${data.phoneNumberId}/register`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", pin }),
    });
    if (!res.ok) {
      const corpo = (await res.clone().json().catch(() => null)) as { error?: { code?: number; message?: string } } | null;
      if (corpo?.error?.code === 133005) {
        return { ok: false as const, precisaPin: true as const, pinIncorreto: Boolean(data.pin), bloqueado: false };
      }
      if (corpo?.error?.code === 133016) {
        pausaRegistro.set(data.phoneNumberId, Date.now() + 60 * 60_000);
        return { ok: false as const, precisaPin: false as const, pinIncorreto: false, bloqueado: true };
      }
      if (/not exist|não existe/i.test(corpo?.error?.message ?? "")) {
        throw new Error("A Meta ainda não criou a conta deste número. Clique em \"Verificar número\", confirme o código por SMS ou ligação e depois crie o PIN.");
      }
      throw await erroMeta(res, "A Meta não ativou o número. Verifique o código por SMS primeiro.");
    }
    await supabaseAdmin
      .from("whatsapp_numeros")
      .update({ status: "conectado" })
      .eq("phone_number_id", data.phoneNumberId)
      .eq("user_id", context.userId);
    pausaRegistro.delete(data.phoneNumberId);
    return { ok: true as const, precisaPin: false as const, pinIncorreto: false, bloqueado: false };
  });

/** Cria ou troca o PIN de confirmação em duas etapas de um número conectado. */
export const alterarPinWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp-numeros")])
  .inputValidator((input: { phoneNumberId: string; pin: string }) => {
    if (!input?.phoneNumberId) throw new Error("Número inválido.");
    if (!/^\d{6}$/.test(input.pin ?? "")) throw new Error("O PIN precisa ter 6 dígitos.");
    return { phoneNumberId: input.phoneNumberId, pin: input.pin };
  })
  .handler(async ({ data, context }) => {
    const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");
    const { data: numero } = await supabaseAdmin
      .from("whatsapp_numeros")
      .select("waba_id")
      .eq("phone_number_id", data.phoneNumberId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!numero) throw new Error("Número não encontrado.");
    const token = await tokenDaConta(context.userId, numero.waba_id);
    const res = await fetch(`${GRAPH}/${data.phoneNumberId}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ pin: data.pin }),
    });
    if (!res.ok) throw await erroMeta(res, "A Meta não aceitou o novo PIN.");
    return { ok: true as const };
  });

/** Desativa a confirmação em duas etapas de um número enviando PIN vazio à Meta. */
export const desativarPinWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp-numeros")])
  .inputValidator((input: { phoneNumberId: string }) => {
    if (!input?.phoneNumberId) throw new Error("Número inválido.");
    return { phoneNumberId: input.phoneNumberId };
  })
  .handler(async ({ data, context }) => {
    const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");
    const { data: numero } = await supabaseAdmin
      .from("whatsapp_numeros")
      .select("waba_id")
      .eq("phone_number_id", data.phoneNumberId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!numero) throw new Error("Número não encontrado.");
    const token = await tokenDaConta(context.userId, numero.waba_id);
    const res = await fetch(`${GRAPH}/${data.phoneNumberId}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ pin: "" }),
    });
    if (!res.ok) throw await erroMeta(res, "A Meta não desativou a confirmação em duas etapas deste número.");
    return { ok: true as const };
  });

/** Rebusca na Meta os números das contas já autorizadas pelo usuário. */
export const sincronizarNumerosWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp-numeros")])
  .handler(async ({ context }) => {
    const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");
    const { data: contas, error: contasError } = await supabaseAdmin
      .from("whatsapp_accounts")
      .select("waba_id, access_token")
      .eq("user_id", context.userId);
    if (contasError) throw new Error(contasError.message);
    if (!contas || contas.length === 0) {
      throw new Error("Nenhuma conta do WhatsApp conectada ainda.");
    }

    const appId = process.env["META_APP_ID"];
    const appSecret = process.env["META_APP_SECRET"];

    // Um mesmo login pode autorizar mais de uma conta comercial; descobre todas.
    const pares = new Map<string, string>();
    for (const conta of contas) {
      if (!conta.access_token) continue;
      pares.set(conta.waba_id, conta.access_token);
      if (!appId || !appSecret) continue;
      const dbg = await fetch(
        `${GRAPH}/debug_token?input_token=${encodeURIComponent(
          conta.access_token
        )}&access_token=${encodeURIComponent(`${appId}|${appSecret}`)}`
      );
      const dbgJson = (await dbg.json()) as {
        data?: { granular_scopes?: { scope: string; target_ids?: string[] }[] };
      };
      for (const escopo of dbgJson.data?.granular_scopes ?? []) {
        if (escopo.scope !== "whatsapp_business_management") continue;
        for (const alvo of escopo.target_ids ?? []) {
          if (!pares.has(alvo)) pares.set(alvo, conta.access_token);
        }
      }
    }

    const { limitesContasDoDono } = await import("./contas-extras.server");
    const { selecionarContasPermitidas } = await import("./contas-extras");
    const limite = (await limitesContasDoDono(context.userId)).whatsapp;
    const existentes = await supabaseAdmin.from("whatsapp_numeros").select("phone_number_id").eq("user_id", context.userId);
    if (existentes.error) throw new Error("Não foi possível verificar os números já conectados.");
    const ids = new Set((existentes.data ?? []).map((n) => String(n.phone_number_id)));
    let total = 0;
    for (const [wabaId, token] of pares) {
      const res = await fetch(
        `${GRAPH}/${wabaId}/phone_numbers?fields=id,display_phone_number,verified_name,code_verification_status,status,platform_type`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const json = (await res.json()) as {
        data?: {
          id: string;
          display_phone_number?: string;
          verified_name?: string;
          code_verification_status?: string;
          status?: string;
          platform_type?: string;
        }[];
        error?: { message?: string };
      };
      if (!res.ok) continue;
      const permitidos = new Set(selecionarContasPermitidas([...ids], (json.data ?? []).map((n) => n.id), limite));
      const lista = (json.data ?? []).filter((n) => permitidos.has(n.id));
      if (lista.length === 0) continue;

      await supabaseAdmin.from("whatsapp_accounts").upsert(
        { user_id: context.userId, waba_id: wabaId, access_token: token },
        { onConflict: "user_id,waba_id" }
      );
      {
        const { garantirModeloNotificacao } = await import("./whatsapp-modelo-notificacao.server");
        await garantirModeloNotificacao(token, wabaId);
      }

      const { error } = await supabaseAdmin.from("whatsapp_numeros").upsert(
        lista.map((n) => ({
          user_id: context.userId,
          waba_id: wabaId,
          phone_number_id: n.id,
          display_phone_number: n.display_phone_number ?? null,
          verified_name: n.verified_name ?? null,
          status: statusReal(n),
        })),
        { onConflict: "phone_number_id" }
      );
      if (error) throw new Error(error.message);
      lista.forEach((n) => ids.add(n.id));
      total += lista.length;
    }

    return {
      ok: true,
      total,
      aviso:
        total === 0
          ? `A Meta autorizou ${pares.size} conta(s) comercial(is), mas nenhuma delas tem número cadastrado. Adicione e verifique o número no WhatsApp Manager e clique em Atualizar números.`
          : null,
    };

  });


export const removerNumeroWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp-numeros")])
  .inputValidator((input: { id: string }) => {
    if (!input?.id) throw new Error("Número inválido.");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");
    const { data: numero } = await supabaseAdmin
      .from("whatsapp_numeros")
      .select("id, waba_id, phone_number_id")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .maybeSingle<{ id: string; waba_id: string; phone_number_id: string }>();
    if (!numero) throw new Error("Número não encontrado.");

    // 1) Remove o número da Cloud API da Meta (desregistra).
    const { data: conta } = await supabaseAdmin
      .from("whatsapp_accounts")
      .select("access_token")
      .eq("user_id", context.userId)
      .eq("waba_id", numero.waba_id)
      .maybeSingle<{ access_token: string | null }>();
    let aviso: string | null = null;
    if (conta?.access_token) {
      try {
        const r = await fetch(`${GRAPH}/${numero.phone_number_id}/deregister`, {
          method: "POST",
          headers: { Authorization: `Bearer ${conta.access_token}` },
        });
        if (!r.ok) {
          console.error("whatsapp deregister", r.status, await r.text());
        }
      } catch (e) {
        console.error("whatsapp deregister", e instanceof Error ? e.message : e);
      }
      // Remove o número da WABA para liberá-lo em outra conta.
      try {
        const d = await fetch(`${GRAPH}/${numero.phone_number_id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${conta.access_token}` },
        });
        if (!d.ok) {
          const txt = await d.text();
          console.error("whatsapp delete number", d.status, txt);
          let msg = "";
          try { msg = JSON.parse(txt)?.error?.message ?? ""; } catch { /* ignore */ }
          aviso = `A Meta não removeu o número da conta do WhatsApp${msg ? ` (${msg})` : ""}. Os dados do painel foram apagados mesmo assim.`;
        }
      } catch (e) {
        console.error("whatsapp delete number", e instanceof Error ? e.message : e);
        aviso = "Não foi possível falar com a Meta para remover o número. Os dados do painel foram apagados mesmo assim.";
      }
    }
    pausaRegistro.delete(numero.phone_number_id);

    // 2) Apaga conversas, mensagens e controles de IA desse número.
    const { data: conversas } = await supabaseAdmin
      .from("whatsapp_conversas")
      .select("id")
      .eq("user_id", context.userId)
      .eq("phone_number_id", numero.phone_number_id);
    const ids = (conversas ?? []).map((c: { id: string }) => c.id);
    for (let i = 0; i < ids.length; i += 200) {
      const lote = ids.slice(i, i + 200);
      await supabaseAdmin.from("whatsapp_mensagens").delete().in("conversa_id", lote);
      await supabaseAdmin.from("whatsapp_conversa_tags").delete().in("conversa_id", lote);
      await supabaseAdmin.from("whatsapp_fluxo_execucoes").delete().in("conversa_id", lote);
      await supabaseAdmin.from("whatsapp_avaliacoes").delete().in("conversa_id", lote);
      await supabaseAdmin.from("whatsapp_ai_runs").delete().in("conversation_id", lote);
      await supabaseAdmin
        .from("whatsapp_ai_conversation_controls")
        .delete()
        .eq("user_id", context.userId)
        .in("conversation_id", lote);
    }

    // Campanhas (contatos caem em cascata) e lembretes enviados por este número.
    const { data: camps } = await supabaseAdmin
      .from("whatsapp_campanhas")
      .select("id")
      .eq("user_id", context.userId)
      .eq("phone_number_id", numero.phone_number_id);
    const campIds = (camps ?? []).map((c: { id: string }) => c.id);
    if (campIds.length) {
      await supabaseAdmin.from("whatsapp_campanha_contatos").delete().in("campanha_id", campIds);
      await supabaseAdmin.from("whatsapp_campanhas").delete().in("id", campIds);
    }
    await supabaseAdmin
      .from("whatsapp_lembretes")
      .delete()
      .eq("user_id", context.userId)
      .eq("phone_number_id", numero.phone_number_id);

    // Tira o número da lista de números dos fluxos.
    const { data: fluxos } = await supabaseAdmin
      .from("whatsapp_fluxos")
      .select("id, numeros")
      .eq("user_id", context.userId)
      .contains("numeros", [numero.phone_number_id]);
    for (const f of (fluxos ?? []) as { id: string; numeros: string[] }[]) {
      await supabaseAdmin
        .from("whatsapp_fluxos")
        .update({ numeros: f.numeros.filter((n) => n !== numero.phone_number_id) })
        .eq("id", f.id);
    }
    const { error: convError } = await supabaseAdmin
      .from("whatsapp_conversas")
      .delete()
      .eq("user_id", context.userId)
      .eq("phone_number_id", numero.phone_number_id);
    if (convError) throw new Error(convError.message);

    // 3) Remove o número do painel.
    const { error } = await supabaseAdmin
      .from("whatsapp_numeros")
      .delete()
      .eq("id", numero.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);

    // Limpa sobras de números excluídos antes desta correção.
    const { data: restantes } = await supabaseAdmin
      .from("whatsapp_numeros")
      .select("phone_number_id")
      .eq("user_id", context.userId);
    const ativos = (restantes ?? []).map((r: { phone_number_id: string }) => r.phone_number_id);
    const filtro = `(${ativos.map((a) => `"${a}"`).join(",")})`;
    for (const tabela of ["whatsapp_conversas", "whatsapp_campanhas", "whatsapp_lembretes"]) {
      let q = supabaseAdmin.from(tabela).delete().eq("user_id", context.userId);
      if (ativos.length) q = q.not("phone_number_id", "in", filtro);
      const { error: e } = await q;
      if (e) console.error("whatsapp limpeza", tabela, e.message);
    }

    // 4) Se a conta comercial ficou sem números, desvincula o app da Meta dela.
    const { count } = await supabaseAdmin
      .from("whatsapp_numeros")
      .select("id", { count: "exact", head: true })
      .eq("waba_id", numero.waba_id);
    if (!count && conta?.access_token) {
      try {
        await fetch(`${GRAPH}/${numero.waba_id}/subscribed_apps`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${conta.access_token}` },
        });
      } catch {
        /* ignora */
      }
    }
    return { ok: true, aviso };
  });

type ConectarInput = {
  code: string;
  wabaId?: string | null;
  phoneNumberId?: string | null;
  nome?: string;
};

/** Troca o código do Cadastro Incorporado por um token e salva os números da conta. */
export const conectarWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp-numeros")])
  .inputValidator((input: ConectarInput) => {
    if (!input?.code) throw new Error("Código de autorização ausente.");
    if (input.nome !== undefined && (typeof input.nome !== "string" || input.nome.trim().length > 100)) {
      throw new Error("Informe um nome com até 100 caracteres.");
    }
    return { ...input, nome: input.nome?.trim() };
  })
  .handler(async ({ data, context }) => {
    const appId = process.env["META_APP_ID"];
    const appSecret = process.env["META_APP_SECRET"];
    if (!appId || !appSecret) {
      throw new Error("A integração com a Meta ainda não está configurada nesta conta.");
    }

    const tokenRes = await fetch(
      `${GRAPH}/oauth/access_token?client_id=${encodeURIComponent(appId)}&client_secret=${encodeURIComponent(
        appSecret
      )}&code=${encodeURIComponent(data.code)}`
    );
    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      error?: { message?: string };
    };
    if (!tokenRes.ok || !tokenJson.access_token) {
      throw new Error(
        tokenJson.error?.message ?? "Não foi possível concluir a conexão com a Meta."
      );
    }
    const accessToken = tokenJson.access_token;

    const escopos = await escoposDoToken(accessToken, appId, appSecret);
    let wabaId = data.wabaId ?? null;
    if (!wabaId) {
      const candidatos = escopos.management;
      // Escolhe a conta comercial que realmente contém o número escolhido.
      if (data.phoneNumberId && candidatos.length > 1) {
        for (const w of candidatos) {
          const r = await fetch(`${GRAPH}/${w}/phone_numbers?fields=id`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          const j = (await r.json().catch(() => ({}))) as { data?: { id: string }[] };
          if (j.data?.some((n) => n.id === data.phoneNumberId)) { wabaId = w; break; }
        }
      }
      wabaId = wabaId ?? candidatos[0] ?? null;
    }
    if (!wabaId) {
      throw new Error(
        "Não encontramos uma conta comercial do WhatsApp vinculada a esse login."
      );
    }
    if (escopos.lido && !escopos.messaging.includes(wabaId)) {
      throw new Error(
        "A Meta não liberou a permissão de envio de mensagens para esta conta comercial. Conecte novamente e, na janela da Meta, mantenha marcadas todas as permissões e a conta comercial correta."
      );
    }

    // Assina o app para receber as mensagens dessa conta comercial.
    const assinaturaRes = await fetch(`${GRAPH}/${wabaId}/subscribed_apps`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!assinaturaRes.ok) {
      const assinaturaJson = (await assinaturaRes.json()) as {
        error?: { message?: string; code?: number };
      };
      const codigo = assinaturaJson.error?.code
        ? ` (código ${assinaturaJson.error.code})`
        : "";
      throw new Error(
        `${assinaturaJson.error?.message ?? "A Meta não permitiu assinar as mensagens desta conta."}${codigo}`
      );
    }

    const numerosRes = await fetch(
      `${GRAPH}/${wabaId}/phone_numbers?fields=id,display_phone_number,verified_name,code_verification_status,status,platform_type`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const numerosJson = (await numerosRes.json()) as {
      data?: {
        id: string;
        display_phone_number?: string;
        verified_name?: string;
        code_verification_status?: string;
          status?: string;
          platform_type?: string;
      }[];
      error?: { message?: string };
    };
    if (!numerosRes.ok) {
      throw new Error(numerosJson.error?.message ?? "Não foi possível listar os números.");
    }

    const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");

    const { error: contaError } = await supabaseAdmin.from("whatsapp_accounts").upsert(
      { user_id: context.userId, waba_id: wabaId, access_token: accessToken },
      { onConflict: "user_id,waba_id" }
    );
    if (contaError) throw new Error(contaError.message);
    {
      const { garantirModeloNotificacao } = await import("./whatsapp-modelo-notificacao.server");
      await garantirModeloNotificacao(accessToken, wabaId);
    }

    type NumeroMeta = {
      id: string;
      display_phone_number?: string;
      verified_name?: string;
      code_verification_status?: string;
          status?: string;
          platform_type?: string;
    };

    const todos: NumeroMeta[] = numerosJson.data ?? [];
    let lista = data.phoneNumberId
      ? todos.filter((n) => n.id === data.phoneNumberId)
      : todos;

    // Se o filtro não bateu, mantemos todos os números da conta comercial.
    if (lista.length === 0 && todos.length > 0) lista = todos;

    // Último recurso: buscar o número escolhido diretamente pelo ID.
    if (lista.length === 0 && data.phoneNumberId) {
      const unicoRes = await fetch(
        `${GRAPH}/${data.phoneNumberId}?fields=id,display_phone_number,verified_name,code_verification_status,status,platform_type`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      const unicoJson = (await unicoRes.json()) as NumeroMeta & {
        error?: { message?: string };
      };
      if (unicoRes.ok && unicoJson.id) lista = [unicoJson];
    }

    if (lista.length === 0) {
      return {
        ok: true,
        total: 0,
        aviso:
          "A conexão foi autorizada, mas essa conta comercial ainda não tem número cadastrado. Adicione e verifique o número no WhatsApp Manager e clique em Atualizar números.",
      };
    }

    const { limitesContasDoDono } = await import("./contas-extras.server");
    const { selecionarContasPermitidas } = await import("./contas-extras");
    const limite = (await limitesContasDoDono(context.userId)).whatsapp;
    const existentes = await supabaseAdmin.from("whatsapp_numeros").select("phone_number_id").eq("user_id", context.userId);
    if (existentes.error) throw new Error("Não foi possível verificar os números já conectados.");
    const permitidos = new Set(selecionarContasPermitidas((existentes.data ?? []).map((n) => String(n.phone_number_id)), lista.map((n) => n.id), limite));
    const excedeu = lista.some((n) => !permitidos.has(n.id));
    lista = lista.filter((n) => permitidos.has(n.id));
    if (!lista.length) throw new Error(`Seu plano permite ${limite} número(s) de WhatsApp. Contrate uma conta extra por R$ 50/mês antes de conectar outro número.`);

    const { error } = await supabaseAdmin.from("whatsapp_numeros").upsert(
      lista.map((n) => ({
        user_id: context.userId,
        waba_id: wabaId,
        phone_number_id: n.id,
        display_phone_number: n.display_phone_number ?? null,
        verified_name: n.verified_name ?? null,
        status: statusReal(n),
      })),
      { onConflict: "phone_number_id" }
    );
    if (error) throw new Error(error.message);

    // Coexistência: pede à Meta contatos e histórico do app do celular (só vale nas primeiras 24h).
    await Promise.all(lista.map(async (n) => {
      if (n.platform_type === "CLOUD_API" && n.code_verification_status !== "NOT_VERIFIED") return;
      for (const sync_type of ["smb_app_state_sync", "history"]) {
        await fetch(`${GRAPH}/${n.id}/smb_app_data`, {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({ messaging_product: "whatsapp", sync_type }),
        }).catch(() => null);
      }
    }));

    let aviso: string | null = excedeu ? "Alguns números não foram conectados porque ultrapassam as vagas contratadas. Cada número adicional custa R$ 50/mês." : null;
    if (data.nome) {
      const escolhido = lista.find((n) => n.id === data.phoneNumberId) ?? (lista.length === 1 ? lista[0] : undefined);
      if (escolhido) {
        const { error: nomeError } = await supabaseAdmin.from("whatsapp_numeros")
          .update({ nome: data.nome }).eq("phone_number_id", escolhido.id).eq("user_id", context.userId);
        if (nomeError) aviso = "Número conectado, mas o nome não foi salvo. Aplique a atualização de nomes no banco externo e salve o nome na página Números.";
      } else {
        aviso = "Números conectados. Defina o nome de cada um na página Números.";
      }
    }
    return { ok: true, total: lista.length, aviso };


  });

/* ----------------- Cadastro de número pelo painel ----------------- */

async function tokenDaConta(userId: string, wabaId: string) {
  const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");
  const { data } = await supabaseAdmin
    .from("whatsapp_accounts")
    .select("access_token")
    .eq("user_id", userId)
    .eq("waba_id", wabaId)
    .maybeSingle();
  if (!data?.access_token) {
    throw new Error("A autorização da Meta expirou. Conecte o WhatsApp novamente.");
  }
  return data.access_token;
}

async function erroMeta(res: Response, padrao: string) {
  const json = (await res.json().catch(() => ({}))) as {
    error?: { message?: string; error_user_msg?: string; code?: number };
  };
  const msg = json.error?.error_user_msg ?? json.error?.message ?? padrao;
  const codigo = json.error?.code ? ` (código ${json.error.code})` : "";
  return new Error(`${msg}${codigo}`);
}

/** Contas comerciais já autorizadas, para escolher onde cadastrar o número. */
export const listarContasWhatsapp = createServerFn({ method: "GET" })
  .middleware([exigirPagina("/whatsapp-numeros")])
  .handler(async ({ context }) => {
    const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");
    const { data, error } = await supabaseAdmin
      .from("whatsapp_accounts")
      .select("waba_id")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map((c) => ({ wabaId: c.waba_id }));
  });

/** Cadastra o número na conta comercial e pede o código de verificação. */
export const cadastrarNumeroWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp-numeros")])
  .inputValidator(
    (input: {
      wabaId: string;
      ddi: string;
      numero: string;
      nomeExibicao: string;
      metodo: "SMS" | "VOICE";
    }) => {
      const ddi = (input?.ddi ?? "").replace(/\D/g, "");
      const numero = (input?.numero ?? "").replace(/\D/g, "");
      const nomeExibicao = (input?.nomeExibicao ?? "").trim();
      if (!input?.wabaId) throw new Error("Escolha a conta comercial.");
      if (!ddi || ddi.length > 4) throw new Error("Informe um código de país válido.");
      if (numero.length < 8 || numero.length > 15)
        throw new Error("Informe um número de telefone válido.");
      if (nomeExibicao.length < 2 || nomeExibicao.length > 60)
        throw new Error("O nome de exibição deve ter entre 2 e 60 caracteres.");
      return {
        wabaId: input.wabaId,
        ddi,
        numero,
        nomeExibicao,
        metodo: input.metodo === "VOICE" ? ("VOICE" as const) : ("SMS" as const),
      };
    }
  )
  .handler(async ({ data, context }) => {
    const token = await tokenDaConta(context.userId, data.wabaId);

    const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");
    const { limitesContasDoDono } = await import("./contas-extras.server");
    const limite = (await limitesContasDoDono(context.userId)).whatsapp;
    const existentes = await supabaseAdmin.from("whatsapp_numeros").select("id", { count: "exact", head: true }).eq("user_id", context.userId);
    if (existentes.error) throw new Error("Não foi possível verificar os números já conectados.");
    if ((existentes.count ?? 0) >= limite) throw new Error("Contrate uma conta extra por R$ 50/mês antes de cadastrar outro número.");

    const criarRes = await fetch(`${GRAPH}/${data.wabaId}/phone_numbers`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        cc: data.ddi,
        phone_number: data.numero,
        verified_name: data.nomeExibicao,
      }),
    });
    const criarJson = (await criarRes.clone().json().catch(() => ({}))) as { id?: string };
    if (!criarRes.ok || !criarJson.id) {
      throw await erroMeta(criarRes, "A Meta não aceitou o cadastro desse número.");
    }
    const phoneNumberId = criarJson.id;

    await supabaseAdmin.from("whatsapp_numeros").upsert(
      {
        user_id: context.userId,
        waba_id: data.wabaId,
        phone_number_id: phoneNumberId,
        display_phone_number: `+${data.ddi} ${data.numero}`,
        verified_name: data.nomeExibicao,
        status: "pendente",
      },
      { onConflict: "phone_number_id" }
    );

    const codigoRes = await fetch(`${GRAPH}/${phoneNumberId}/request_code`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ code_method: data.metodo, language: "pt_BR" }),
    });
    if (!codigoRes.ok) {
      throw await erroMeta(codigoRes, "A Meta não conseguiu enviar o código.");
    }

    return { ok: true, phoneNumberId };
  });

/** Reenvia o código de verificação de um número já cadastrado. */
export const reenviarCodigoWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp-numeros")])
  .inputValidator((input: { phoneNumberId: string; metodo: "SMS" | "VOICE" }) => {
    if (!input?.phoneNumberId) throw new Error("Número inválido.");
    return {
      phoneNumberId: input.phoneNumberId,
      metodo: input.metodo === "VOICE" ? ("VOICE" as const) : ("SMS" as const),
    };
  })
  .handler(async ({ data, context }) => {
    const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");
    const { data: numero } = await supabaseAdmin
      .from("whatsapp_numeros")
      .select("waba_id")
      .eq("phone_number_id", data.phoneNumberId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!numero) throw new Error("Número não encontrado.");
    const token = await tokenDaConta(context.userId, numero.waba_id);

    const res = await fetch(`${GRAPH}/${data.phoneNumberId}/request_code`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ code_method: data.metodo, language: "pt_BR" }),
    });
    if (!res.ok) throw await erroMeta(res, "A Meta não conseguiu enviar o código.");
    return { ok: true };
  });

/** Confirma o código recebido e ativa o número para envio e recebimento. */
export const confirmarCodigoWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp-numeros")])
  .inputValidator((input: { phoneNumberId: string; codigo: string }) => {
    const codigo = (input?.codigo ?? "").replace(/\D/g, "");
    if (!input?.phoneNumberId) throw new Error("Número inválido.");
    if (codigo.length !== 6) throw new Error("O código tem 6 dígitos.");
    return { phoneNumberId: input.phoneNumberId, codigo };
  })
  .handler(async ({ data, context }) => {
    const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");
    const { data: numero } = await supabaseAdmin
      .from("whatsapp_numeros")
      .select("waba_id")
      .eq("phone_number_id", data.phoneNumberId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!numero) throw new Error("Número não encontrado.");
    const token = await tokenDaConta(context.userId, numero.waba_id);

    const verificarRes = await fetch(`${GRAPH}/${data.phoneNumberId}/verify_code`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ code: data.codigo }),
    });
    if (!verificarRes.ok) {
      throw await erroMeta(verificarRes, "Código incorreto ou expirado.");
    }

    // O registro (/register) é feito em seguida, com o PIN escolhido pelo usuário.
    return { ok: true, proximo: "pin" as const };
  });

/* ------------------------------ Conversas ------------------------------ */

// As tabelas de conversas vivem no banco externo; se ainda não existirem,
// devolvemos listas vazias em vez de quebrar a tela.
function tabelaAusente(error: { code?: string; message?: string }) {
  return (
    error?.code === "PGRST205" ||
    /schema cache|does not exist/i.test(error?.message ?? "")
  );
}

// Colunas de mídia são opcionais: o painel continua funcionando sem elas.
function colunaAusente(error: { code?: string; message?: string }) {
  return (
    error?.code === "42703" ||
    error?.code === "PGRST204" ||
    /column .* does not exist|media_id/i.test(error?.message ?? "")
  );
}

const LIMITE_CONVERSAS = 30;
const LIMITE_MENSAGENS = 40;

type ConversaLista = {
  id: string;
  phone_number_id: string;
  contato_wa_id: string;
  contato_nome: string | null;
  ultima_mensagem: string | null;
  ultima_em: string;
  nao_lidas: number;
  manual_takeover: boolean;
  atendente_nome: string | null;
  ultima_direcao?: string | null;
  ultima_tipo?: string | null;
  status_atendimento?: string | null;
};

export const listarConversasWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp")])
  .inputValidator(
    (input: { antes?: string | null; numero?: string | null; busca?: string | null; tagId?: string | null; conversaIds?: string[] | null; filtro?: FiltroConversa } | undefined) => ({
      filtro: input?.filtro === "ia" || input?.filtro === "pendente" ? input.filtro : "todos",
      antes: typeof input?.antes === "string" ? input.antes : null,
      numero: typeof input?.numero === "string" ? input.numero : null,
      busca: typeof input?.busca === "string" ? input.busca.slice(0, 60) : null,
      tagId: typeof input?.tagId === "string" ? input.tagId : null,
      conversaIds: Array.isArray(input?.conversaIds)
        ? input.conversaIds.filter((x): x is string => typeof x === "string").slice(0, 500)
        : null,
    }),
  )
  .handler(async ({ data, context }): Promise<{ itens: ConversaLista[]; proximo: string | null }> => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    // Paginação por cursor: usa o índice (user_id, ultima_em desc) sem OFFSET.
    let consulta = chatDb
      .from("whatsapp_conversas")
      .select("*")
      .eq("user_id", context.userId);
    if (data.numero) consulta = consulta.eq("phone_number_id", data.numero);
    if (data.antes) consulta = consulta.lt("ultima_em", data.antes);
    // Filtro por tags selecionadas (ids já resolvidos no navegador; user_id garante o dono).
    if (data.conversaIds) {
      if (data.conversaIds.length === 0) return { itens: [], proximo: null };
      consulta = consulta.in("id", data.conversaIds);
    }
    if (data.tagId) {
      const { data: vinc } = await chatDb
        .from("whatsapp_conversa_tags")
        .select("conversa_id")
        .eq("user_id", context.userId)
        .eq("tag_id", data.tagId);
      const idsTag = (vinc ?? []).map((v) => v.conversa_id as string);
      if (idsTag.length === 0) return { itens: [], proximo: null };
      consulta = consulta.in("id", idsTag);
    }
    const { termo, telefone } = normalizarBuscaConversa(data.busca);
    if (telefone) {
      consulta = consulta.ilike("contato_wa_id", `%${telefone}%`);
    } else if (termo) {
      // Busca por nome/número ou por nome de tag (todas as conversas com a tag).
      const { data: tagsAchadas } = await chatDb
        .from("whatsapp_tags")
        .select("id")
        .eq("user_id", context.userId)
        .ilike("nome", `%${termo}%`);
      let idsPorTag: string[] = [];
      if (tagsAchadas?.length) {
        const { data: vinc } = await chatDb
          .from("whatsapp_conversa_tags")
          .select("conversa_id")
          .eq("user_id", context.userId)
          .in("tag_id", tagsAchadas.map((t) => t.id as string));
        idsPorTag = [...new Set((vinc ?? []).map((v) => v.conversa_id as string))].slice(0, 300);
      }
      const filtros = [`contato_nome.ilike.%${termo}%`, `contato_wa_id.ilike.%${termo}%`];
      if (idsPorTag.length) filtros.push(`id.in.(${idsPorTag.join(",")})`);
      consulta = consulta.or(filtros.join(","));
    }
    let { data: linhas, error } = await consulta
      .order("ultima_em", { ascending: false })
      .limit(LIMITE_CONVERSAS);
    if (error) {
      if (tabelaAusente(error)) return { itens: [], proximo: null };
      throw new Error(error.message);
    }
    type Linha = Omit<ConversaLista, "manual_takeover" | "atendente_nome">;
    let proximo = linhas?.length === LIMITE_CONVERSAS ? (linhas[linhas.length - 1]?.ultima_em as string | undefined) ?? null : null;
    if (data.filtro !== "todos") {
      const { data: numerosIa, error: erroNumeros } = await chatDb.from("whatsapp_numeros")
        .select("phone_number_id, whatsapp_ai_agent_id").eq("user_id", context.userId).limit(500);
      if (erroNumeros) throw new Error("Não foi possível consultar o atendimento dos números.");
      const comIa = new Set((numerosIa ?? []).filter((n) => n.whatsapp_ai_agent_id).map((n) => n.phone_number_id));
      const encontrados: Linha[] = [];
      for (let rodada = 0; rodada < 20; rodada++) {
        const lote = (linhas ?? []) as Linha[];
        if (!lote.length) { proximo = null; break; }
        const { data: controles, error: erroControles } = await chatDb.from("whatsapp_ai_conversation_controls")
          .select("*").eq("user_id", context.userId).in("conversation_id", lote.map((c) => c.id));
        if (erroControles) throw new Error("Não foi possível consultar o atendimento das conversas.");
        const manuais = new Map((controles ?? []).map((c) => [c.conversation_id, Boolean(c.manual_takeover)]));
        const concluidas = new Set((controles ?? []).filter((c) => c.redirecionado_em && c.redirecionado_motivo === "Atendimento concluído (lead qualificado)").map((c) => c.conversation_id));
        for (const c of lote) {
          proximo = c.ultima_em;
          const finalizada = c.status_atendimento === "concluido" || c.status_atendimento === "encerrado" || concluidas.has(c.id);
          if (correspondeFiltroConversa(data.filtro as FiltroConversa, comIa.has(c.phone_number_id), manuais.get(c.id) ?? false, finalizada)) encontrados.push(c);
          if (encontrados.length === LIMITE_CONVERSAS) break;
        }
        if (encontrados.length === LIMITE_CONVERSAS) break;
        if (lote.length < LIMITE_CONVERSAS) { proximo = null; break; }
        ({ data: linhas, error } = await consulta.lt("ultima_em", proximo).order("ultima_em", { ascending: false }).limit(LIMITE_CONVERSAS));
        if (error) throw new Error("Não foi possível carregar as conversas filtradas.");
      }
      linhas = encontrados;
    }
    const conversations = (linhas ?? []) as Linha[];
    const ids = conversations.map((conversation) => conversation.id);
    if (ids.length === 0) return { itens: [], proximo };
    const { data: controls } = await chatDb
      .from("whatsapp_ai_conversation_controls")
      .select("*")
      .eq("user_id", context.userId)
      .in("conversation_id", ids);
    const ctrls = (controls ?? []) as { conversation_id: string; manual_takeover: boolean; atendente_membro_id?: string | null }[];
    const manualById = new Map(ctrls.map((control) => [control.conversation_id, control.manual_takeover]));
    const membroIds = [...new Set(ctrls.map((c) => c.atendente_membro_id).filter((x): x is string => Boolean(x)))];
    const nomes = new Map<string, string>();
    if (membroIds.length) {
      const { data: membros } = await chatDb
        .from("equipe_membros" as never)
        .select("id, nome")
        .in("id", membroIds);
      for (const m of (membros ?? []) as { id: string; nome: string }[]) nomes.set(m.id, m.nome);
    }
    const atendenteById = new Map(ctrls.map((c) => [c.conversation_id, c.atendente_membro_id ? nomes.get(c.atendente_membro_id) ?? null : null]));
    // Quem enviou a última mensagem e o tipo dela (para a prévia "Você: ...").
    const ultimas = new Map<string, { direcao: string; tipo: string }>();
    await Promise.all(
      ids.map(async (id) => {
        const { data: m } = await chatDb
          .from("whatsapp_mensagens")
          .select("direcao, tipo")
          .eq("conversa_id", id)
          .order("criado_em", { ascending: false })
          .limit(1)
          .maybeSingle<{ direcao: string; tipo: string }>();
        if (m) ultimas.set(id, m);
      }),
    );
    return {
      itens: conversations.map((conversation) => ({
        id: conversation.id, phone_number_id: conversation.phone_number_id,
        contato_wa_id: conversation.contato_wa_id, contato_nome: conversation.contato_nome,
        ultima_mensagem: conversation.ultima_mensagem, ultima_em: conversation.ultima_em,
        nao_lidas: conversation.nao_lidas,
        ultima_direcao: ultimas.get(conversation.id)?.direcao ?? null,
        ultima_tipo: ultimas.get(conversation.id)?.tipo ?? null,
        manual_takeover: manualById.get(conversation.id) ?? false,
        atendente_nome: atendenteById.get(conversation.id) ?? null,
      })),
      proximo,
    };
  });

type MensagemLista = {
  id: string;
  direcao: string;
  texto: string | null;
  tipo: string;
  status: string | null;
  criado_em: string;
  media_id?: string | null;
  media_mime?: string | null;
  media_nome?: string | null;
};

/** Marca a conversa como lida assim que ela é aberta. */
export const marcarConversaLida = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp")])
  .inputValidator((input: { conversaId: string }) => {
    if (!input?.conversaId) throw new Error("Conversa inválida.");
    return { conversaId: input.conversaId };
  })
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { error } = await chatDb
      .from("whatsapp_conversas")
      .update({ nao_lidas: 0 })
      .eq("id", data.conversaId)
      .eq("user_id", context.userId)
      .gt("nao_lidas", 0);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const renomearContatoWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp")])
  .inputValidator((input: { conversaId: string; nome: string }) => {
    if (!input?.conversaId) throw new Error("Conversa inválida.");
    const nome = typeof input.nome === "string" ? input.nome.trim().slice(0, 60) : "";
    if (!nome) throw new Error("Informe um nome para o contato.");
    return { conversaId: input.conversaId, nome };
  })
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { error } = await chatDb
      .from("whatsapp_conversas")
      .update({ contato_nome: data.nome })
      .eq("id", data.conversaId)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const listarMensagensWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp")])
  .inputValidator((input: { conversaId: string; antes?: string | null; marcarLida?: boolean }) => {
    if (!input?.conversaId) throw new Error("Conversa inválida.");
    return {
      conversaId: input.conversaId,
      antes: typeof input.antes === "string" ? input.antes : null,
      marcarLida: input.marcarLida !== false,
    };
  })
  .handler(async ({ data, context }): Promise<{ itens: MensagemLista[]; anterior: string | null }> => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    // Cursor: busca as mais recentes antes de "antes", usando o índice (conversa_id, criado_em).
    const consulta = (campos: string) => {
      let q = chatDb
        .from("whatsapp_mensagens")
        .select(campos)
        .eq("conversa_id", data.conversaId)
        .eq("user_id", context.userId);
      if (data.antes) q = q.lt("criado_em", data.antes);
      return q.order("criado_em", { ascending: false }).limit(LIMITE_MENSAGENS);
    };

    let { data: mensagens, error } = await consulta(
      "id, direcao, texto, tipo, status, criado_em, media_id, media_mime, media_nome",
    );
    if (error && colunaAusente(error)) {
      ({ data: mensagens, error } = await consulta(
        "id, direcao, texto, tipo, status, criado_em",
      ));
    }
    if (error) {
      if (tabelaAusente(error)) return { itens: [], anterior: null };
      throw new Error(error.message);
    }

    if (!data.antes && data.marcarLida) {
      await chatDb
        .from("whatsapp_conversas")
        .update({ nao_lidas: 0 })
        .eq("id", data.conversaId)
        .eq("user_id", context.userId)
        .gt("nao_lidas", 0);
    }

    const lista = ((mensagens ?? []) as unknown as MensagemLista[]).reverse();
    return {
      itens: lista,
      anterior: lista.length === LIMITE_MENSAGENS ? lista[0].criado_em : null,
    };
  });


export const enviarMensagemWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp")])
  .inputValidator((input: { conversaId: string; texto: string; enviadoEm?: string }) => {
    if (!input?.conversaId) throw new Error("Conversa inválida.");
    if (!input?.texto?.trim()) throw new Error("Escreva uma mensagem antes de enviar.");
    // Horário em que o usuário apertou enviar: mantém a ordem mesmo se o salvamento atrasar.
    const t = input.enviadoEm ? Date.parse(input.enviadoEm) : NaN;
    const agora = Date.now();
    const enviadoEm = new Date(
      Number.isFinite(t) && Math.abs(agora - t) < 10 * 60_000 ? t : agora,
    ).toISOString();
    return { conversaId: input.conversaId, texto: input.texto.trim(), enviadoEm };
  })
  .handler(async ({ data, context }) => {
    const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");

    const { data: conversa, error: conversaError } = await chatDb
      .from("whatsapp_conversas")
      .select("id, phone_number_id, contato_wa_id")
      .eq("id", data.conversaId)
      .eq("user_id", context.userId)
      .maybeSingle<{ id: string; phone_number_id: string; contato_wa_id: string }>();
    if (conversaError) throw new Error(conversaError.message);
    if (!conversa) throw new Error("Conversa não encontrada.");


    const { data: numero } = await supabaseAdmin
      .from("whatsapp_numeros")
      .select("waba_id, whatsapp_ai_agent_id")
      .eq("phone_number_id", conversa.phone_number_id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!numero) throw new Error("Número não está mais conectado.");

    const { data: conta } = await supabaseAdmin
      .from("whatsapp_accounts")
      .select("access_token")
      .eq("user_id", context.userId)
      .eq("waba_id", numero.waba_id)
      .maybeSingle();
    if (!conta?.access_token) {
      throw new Error("A autorização da Meta expirou. Conecte o WhatsApp novamente.");
    }

    // Assinatura em negrito: nome da conta (dono) ou "Nome - função" (colaborador).
    const { assinaturaDoRemetente } = await import("./assinatura-mensagem.server");
    const assinatura = await assinaturaDoRemetente(context);
    const corpo = assinatura ? `*${assinatura}*\n\n${data.texto}` : data.texto;

    const envioRes = await fetch(`${GRAPH}/${conversa.phone_number_id}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${conta.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: conversa.contato_wa_id,
        type: "text",
        text: { body: corpo },
      }),
    });
    const envioJson = (await envioRes.json()) as {
      messages?: { id: string }[];
      error?: { message?: string; code?: number };
    };
    if (!envioRes.ok) {
      const codigo = envioJson.error?.code ? ` (código ${envioJson.error.code})` : "";
      throw new Error(
        `${envioJson.error?.message ?? "A Meta recusou o envio da mensagem."}${codigo}`
      );
    }

    // Responder pelo painel também é atendimento humano: pausa a IA; a mensagem de finalização a devolve.
    const { carregarMensagemFinalizacao, devolverParaIa, pausarPelaEquipe } = await import("./atendimento-humano.server");
    const { ehFinalizacao } = await import("./entrada-whatsapp");
    const agentId = (numero.whatsapp_ai_agent_id as string | null) ?? null;
    const finalizou = ehFinalizacao(data.texto, await carregarMensagemFinalizacao(chatDb, context.userId, agentId));
    if (!finalizou) await pausarPelaEquipe(chatDb, context.userId, conversa.id);

    await chatDb.from("whatsapp_mensagens").insert({
      conversa_id: conversa.id,
      user_id: context.userId,
      wa_message_id: envioJson.messages?.[0]?.id ?? null,
      direcao: "saida",
      tipo: "text",
      texto: data.texto,
      status: "enviada",
      criado_em: data.enviadoEm,
    });

    await chatDb
      .from("whatsapp_conversas")
      .update({ ultima_mensagem: data.texto, ultima_em: data.enviadoEm })
      .eq("id", conversa.id)
      .lte("ultima_em", data.enviadoEm);

    if (finalizou) {
      await devolverParaIa(chatDb, {
        userId: context.userId, conversaId: conversa.id, phoneNumberId: conversa.phone_number_id,
        contatoWaId: conversa.contato_wa_id, agentId, token: conta.access_token,
      });
    }

    return { ok: true };
  });

/* -------------------------------- Mídia -------------------------------- */

type MidiaInput = {
  conversaId: string;
  tipo: "image" | "audio" | "document";
  mimeType: string;
  nomeArquivo: string;
  dadosBase64: string;
  legenda?: string | null;
};

function base64ParaBytes(base64: string) {
  const limpo = base64.includes(",") ? base64.slice(base64.indexOf(",") + 1) : base64;
  const binario = atob(limpo);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

async function dadosDaConversa(conversaId: string, userId: string) {
  const { chatDb: supabaseAdmin } = await import("@/integrations/supabase/chat-db.server");
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");

  const { data: conversa, error } = await chatDb
    .from("whatsapp_conversas")
    .select("id, phone_number_id, contato_wa_id")
    .eq("id", conversaId)
    .eq("user_id", userId)
    .maybeSingle<{ id: string; phone_number_id: string; contato_wa_id: string }>();
  if (error) throw new Error(error.message);
  if (!conversa) throw new Error("Conversa não encontrada.");

  const { data: numero } = await supabaseAdmin
    .from("whatsapp_numeros")
    .select("waba_id")
    .eq("phone_number_id", conversa.phone_number_id)
    .eq("user_id", userId)
    .maybeSingle();
  if (!numero) throw new Error("Número não está mais conectado.");

  const { data: conta } = await supabaseAdmin
    .from("whatsapp_accounts")
    .select("access_token")
    .eq("user_id", userId)
    .eq("waba_id", numero.waba_id)
    .maybeSingle();
  if (!conta?.access_token) {
    throw new Error("A autorização da Meta expirou. Conecte o WhatsApp novamente.");
  }

  return { conversa, token: conta.access_token, chatDb };
}

/** Envia áudio gravado, foto ou documento pela API oficial da Meta. */
export const enviarMidiaWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp")])
  .inputValidator((input: MidiaInput) => {
    if (!input?.conversaId) throw new Error("Conversa inválida.");
    if (!input?.dadosBase64) throw new Error("Arquivo inválido.");
    if (!["image", "audio", "document"].includes(input.tipo)) {
      throw new Error("Tipo de arquivo não suportado.");
    }
    return input;
  })
  .handler(async ({ data, context }) => {
    const { conversa, token, chatDb } = await dadosDaConversa(data.conversaId, context.userId);
    const bytes = base64ParaBytes(data.dadosBase64);
    validarArquivoWhatsapp(data.tipo, data.mimeType, bytes.byteLength);

    const form = new FormData();
    form.append("messaging_product", "whatsapp");
    form.append("type", data.mimeType);
    form.append(
      "file",
      new Blob([bytes as unknown as BlobPart], { type: data.mimeType }),
      data.nomeArquivo,
    );

    const uploadRes = await fetch(`${GRAPH}/${conversa.phone_number_id}/media`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    const uploadJson = (await uploadRes.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string; code?: number };
    };
    if (!uploadRes.ok || !uploadJson.id) {
      const codigo = uploadJson.error?.code;
      if (codigo === 190) throw new Error("A autorização da Meta expirou. Reconecte o número do WhatsApp e tente novamente.");
      throw new Error(`A Meta recusou o arquivo${codigo ? ` (código ${codigo})` : ""}. Verifique o formato e o tamanho do arquivo; áudios OGG precisam usar codec Opus.`);
    }

    const legenda = data.legenda?.trim() || null;
    const corpo: Record<string, unknown> = { id: uploadJson.id };
    if (data.tipo === "document") corpo["filename"] = data.nomeArquivo;
    if (legenda && data.tipo !== "audio") corpo["caption"] = legenda;

    const envioRes = await fetch(`${GRAPH}/${conversa.phone_number_id}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: conversa.contato_wa_id,
        type: data.tipo,
        [data.tipo]: corpo,
      }),
    });
    const envioJson = (await envioRes.json().catch(() => ({}))) as {
      messages?: { id?: string }[];
      error?: { message?: string; code?: number };
    };
    if (!envioRes.ok) {
      const codigo = envioJson.error?.code ? ` (código ${envioJson.error.code})` : "";
      if (envioJson.error?.code === 131047) throw new Error("A janela de 24 horas do WhatsApp expirou. Envie um template aprovado antes de enviar arquivos.");
      if (envioJson.error?.code === 190) throw new Error("A autorização da Meta expirou. Reconecte o número do WhatsApp.");
      throw new Error(envioJson.error?.code ? `O arquivo foi ${motivoFalhaWhatsapp(`failed:${envioJson.error.code}`)}.` : `A Meta recusou o envio do arquivo${codigo}. Tente novamente.`);
    }

    const { pausarPelaEquipe } = await import("./atendimento-humano.server");
    await pausarPelaEquipe(chatDb, context.userId, conversa.id);

    const resumo =
      legenda ??
      (data.tipo === "image" ? "📷 Foto" : data.tipo === "audio" ? "🎤 Áudio" : `📎 ${data.nomeArquivo}`);
    const agora = new Date().toISOString();
    const base = {
      conversa_id: conversa.id,
      user_id: context.userId,
      wa_message_id: envioJson.messages?.[0]?.id ?? null,
      direcao: "saida",
      tipo: data.tipo,
      texto: resumo,
      status: "enviada",
      criado_em: agora,
    };

    let { data: mensagemSalva, error: insertError } = await chatDb.from("whatsapp_mensagens").insert({
      ...base,
      media_id: uploadJson.id,
      media_mime: data.mimeType,
      media_nome: data.nomeArquivo,
    }).select("id").single();
    if (insertError && colunaAusente(insertError)) {
      ({ data: mensagemSalva, error: insertError } = await chatDb.from("whatsapp_mensagens").insert(base).select("id").single());
    }
    if (insertError) throw new Error("O arquivo foi enviado à Meta, mas não foi possível registrar o envio. Confira a conversa antes de reenviar.");

    await chatDb
      .from("whatsapp_conversas")
      .update({ ultima_mensagem: resumo, ultima_em: agora })
      .eq("id", conversa.id);

    return { ok: true, mensagemId: (mensagemSalva?.id as string | undefined) ?? null };
  });

/** Baixa da Meta o arquivo de uma mensagem e devolve pronto para exibir. */
export const obterMidiaWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp")])
  .inputValidator((input: { mensagemId: string }) => {
    if (!input?.mensagemId) throw new Error("Mensagem inválida.");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    type Linha = {
      conversa_id: string;
      media_id: string | null;
      media_mime: string | null;
      media_nome: string | null;
      media_cache?: string | null;
    };
    const buscar = (campos: string) =>
      chatDb
        .from("whatsapp_mensagens")
        .select(campos)
        .eq("id", data.mensagemId)
        .eq("user_id", context.userId)
        .maybeSingle<Linha>();
    let { data: mensagem, error } = await buscar("conversa_id, media_id, media_mime, media_nome, media_cache");
    if (error && /media_cache/i.test(error.message ?? "")) {
      ({ data: mensagem, error } = await buscar("conversa_id, media_id, media_mime, media_nome"));
    }
    if (error) throw new Error(error.message);
    if (!mensagem?.media_id) throw new Error("Esta mensagem não tem arquivo salvo.");
    // Imagem já reduzida e guardada no banco: não precisa ir até a Meta.
    if (mensagem.media_cache) {
      return {
        dataUrl: mensagem.media_cache,
        mime: "image/jpeg",
        nome: mensagem.media_nome ?? "imagem.jpg",
        emCache: true,
      };
    }

    const { token, conversa } = await dadosDaConversa(mensagem.conversa_id, context.userId);
    const phoneNumberId = conversa.phone_number_id;
    // Meta exige 2 passos para mídia recebida: consultar o id (devolve uma URL
    // temporária) e depois baixar essa URL com o mesmo token e um User-Agent.
    const infoRes = await fetch(
      `${GRAPH}/${mensagem.media_id}?phone_number_id=${encodeURIComponent(phoneNumberId)}`,
      {
        headers: { Authorization: `Bearer ${token}`, "User-Agent": "Omniasyn/1.0" },
      },
    );
    const info = (await infoRes.json().catch(() => ({}))) as {
      url?: string;
      mime_type?: string;
      error?: { message?: string };
    };
    if (!infoRes.ok || !info.url) {
      throw new Error(info.error?.message ?? "Não foi possível abrir o arquivo na Meta.");
    }

    const arquivoRes = await fetch(info.url, {
      headers: { Authorization: `Bearer ${token}`, "User-Agent": "Omniasyn/1.0" },
    });
    if (!arquivoRes.ok) throw new Error("Não foi possível baixar o arquivo.");
    const buffer = new Uint8Array(await arquivoRes.arrayBuffer());
    let binario = "";
    for (const byte of buffer) binario += String.fromCharCode(byte);
    const mime = mensagem.media_mime ?? info.mime_type ?? "application/octet-stream";

    return {
      dataUrl: `data:${mime};base64,${btoa(binario)}`,
      mime,
      nome: mensagem.media_nome ?? "arquivo",
      emCache: false,
    };
  });

/** Guarda no banco uma versão bem reduzida (JPEG leve) da imagem da mensagem. */
export const salvarCacheImagemWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp")])
  .inputValidator((input: { mensagemId: string; dataUrl: string }) => {
    if (!input?.mensagemId) throw new Error("Mensagem inválida.");
    if (!input.dataUrl?.startsWith("data:image/jpeg;base64,")) throw new Error("Imagem inválida.");
    if (input.dataUrl.length > 200_000) throw new Error("Imagem grande demais para guardar.");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { error } = await chatDb
      .from("whatsapp_mensagens")
      .update({ media_cache: data.dataUrl })
      .eq("id", data.mensagemId)
      .eq("user_id", context.userId);
    // Se a coluna ainda não existir no banco externo, apenas ignoramos.
    return { ok: !error };
  });


/* ---------------- perfil comercial do WhatsApp ---------------- */

async function tokenDoNumero(userId: string, numeroId: string) {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const { data: numero } = await chatDb
    .from("whatsapp_numeros")
    .select("waba_id, phone_number_id")
    .eq("id", numeroId)
    .eq("user_id", userId)
    .maybeSingle<{ waba_id: string; phone_number_id: string }>();
  if (!numero) throw new Error("Número não encontrado.");
  const { data: conta } = await chatDb
    .from("whatsapp_accounts")
    .select("access_token")
    .eq("user_id", userId)
    .eq("waba_id", numero.waba_id)
    .maybeSingle<{ access_token: string | null }>();
  if (!conta?.access_token) throw new Error("A conta da Meta deste número não está conectada.");
  return { token: conta.access_token, phoneNumberId: numero.phone_number_id };
}

function erroPerfilMeta(j: { error?: { message?: string; error_user_msg?: string; code?: number } }, padrao: string) {
  const e = j.error;
  if (!e) return padrao;
  return `${e.error_user_msg ?? e.message ?? padrao}${e.code ? ` (código ${e.code})` : ""}`;
}

export type PerfilWhatsapp = {
  about: string;
  description: string;
  vertical: string;
  email: string;
  address: string;
  websites: string[];
  profile_picture_url: string | null;
};

export const obterPerfilWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp-numeros")])
  .inputValidator((input: { id: string }) => {
    if (!input?.id || typeof input.id !== "string") throw new Error("Número inválido.");
    return { id: input.id };
  })
  .handler(async ({ data, context }): Promise<PerfilWhatsapp> => {
    const { token, phoneNumberId } = await tokenDoNumero(context.userId, data.id);
    const r = await fetch(
      `${GRAPH}/${phoneNumberId}/whatsapp_business_profile?fields=about,address,description,email,profile_picture_url,websites,vertical`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    const j = (await r.json().catch(() => ({}))) as { data?: Partial<PerfilWhatsapp>[]; error?: { message?: string; code?: number } };
    if (!r.ok) throw new Error(erroPerfilMeta(j, "Não foi possível ler o perfil na Meta."));
    const p = j.data?.[0] ?? {};
    return {
      about: p.about ?? "",
      description: p.description ?? "",
      vertical: p.vertical ?? "",
      email: p.email ?? "",
      address: p.address ?? "",
      websites: p.websites ?? [],
      profile_picture_url: p.profile_picture_url ?? null,
    };
  });

const VERTICAIS = ["UNDEFINED","OTHER","AUTO","BEAUTY","APPAREL","EDU","ENTERTAIN","EVENT_PLAN","FINANCE","GROCERY","GOVT","HOTEL","HEALTH","NONPROFIT","PROF_SERVICES","RETAIL","TRAVEL","RESTAURANT","NOT_A_BIZ"];

export const salvarPerfilWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp-numeros")])
  .inputValidator((input: {
    id: string; about: string; description: string; vertical: string; email: string; address: string; websites: string[];
    foto?: { base64: string; mime: string; nome: string } | null;
  }) => {
    if (!input?.id) throw new Error("Número inválido.");
    const about = String(input.about ?? "").trim();
    const description = String(input.description ?? "").trim();
    const address = String(input.address ?? "").trim();
    const email = String(input.email ?? "").trim();
    const vertical = String(input.vertical ?? "");
    const websites = (Array.isArray(input.websites) ? input.websites : []).map((w) => String(w).trim()).filter(Boolean);
    if (about.length < 1 || about.length > 139) throw new Error("O recado precisa ter entre 1 e 139 caracteres.");
    if (description.length > 512) throw new Error("A descrição pode ter no máximo 512 caracteres.");
    if (address.length > 256) throw new Error("O endereço pode ter no máximo 256 caracteres.");
    if (email && (email.length > 128 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) throw new Error("E-mail inválido.");
    if (websites.length > 2) throw new Error("Informe no máximo 2 sites.");
    for (const w of websites) if (!/^https?:\/\/\S+$/i.test(w) || w.length > 256) throw new Error(`Site inválido: ${w}. Comece com http:// ou https://`);
    if (vertical && !VERTICAIS.includes(vertical)) throw new Error("Categoria inválida.");
    const foto = input.foto ?? null;
    if (foto && !/^image\/(jpeg|png)$/.test(foto.mime)) throw new Error("A foto precisa ser JPG ou PNG.");
    if (foto && foto.base64.length > 7_000_000) throw new Error("A foto passa de 5 MB.");
    return { id: input.id, about, description, address, email, vertical, websites, foto };
  })
  .handler(async ({ data, context }) => {
    const { token, phoneNumberId } = await tokenDoNumero(context.userId, data.id);
    const corpo: Record<string, unknown> = {
      messaging_product: "whatsapp",
      about: data.about,
      description: data.description,
      address: data.address,
      email: data.email,
      websites: data.websites,
    };
    if (data.vertical) corpo["vertical"] = data.vertical;

    if (data.foto) {
      const appId = process.env["META_APP_ID"];
      if (!appId) throw new Error("O envio de foto não está configurado.");
      const bytes = Uint8Array.from(atob(data.foto.base64), (c) => c.charCodeAt(0));
      const sessao = await fetch(
        `${GRAPH}/${appId}/uploads?file_length=${bytes.length}&file_type=${encodeURIComponent(data.foto.mime)}&file_name=${encodeURIComponent(data.foto.nome)}`,
        { method: "POST", headers: { Authorization: `Bearer ${token}` } },
      );
      const sj = (await sessao.json().catch(() => ({}))) as { id?: string; error?: { message?: string; code?: number } };
      if (!sessao.ok || !sj.id) throw new Error(erroPerfilMeta(sj, "A Meta recusou o envio da foto."));
      const envio = await fetch(`${GRAPH}/${sj.id}`, {
        method: "POST",
        headers: { Authorization: `OAuth ${token}`, file_offset: "0" },
        body: bytes,
      });
      const ej = (await envio.json().catch(() => ({}))) as { h?: string; error?: { message?: string; code?: number } };
      if (!envio.ok || !ej.h) throw new Error(erroPerfilMeta(ej, "A Meta recusou o envio da foto."));
      corpo["profile_picture_handle"] = ej.h;
    }

    const r = await fetch(`${GRAPH}/${phoneNumberId}/whatsapp_business_profile`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(corpo),
    });
    const j = (await r.json().catch(() => ({}))) as { error?: { message?: string; code?: number } };
    if (!r.ok) {
      console.error("whatsapp perfil", r.status, JSON.stringify(j));
      throw new Error(erroPerfilMeta(j, "A Meta recusou a atualização do perfil."));
    }
    return { ok: true };
  });

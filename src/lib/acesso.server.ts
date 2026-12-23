import { avaliarAcesso, MENSAGEM_SEM_ACESSO, PLANO_CORTESIA, podeReceberCortesia, PREFIXO_CORTESIA, type LinhaAcesso, type TipoAcesso } from "./acesso";

/** Ambiente de cobrança deste servidor, pela chave da Stripe configurada. */
export function ambienteCobranca(): "live" | "sandbox" {
  return /^(sk|rk)_live_/.test(process.env["STRIPE_SECRET_KEY"] ?? "") ? "live" : "sandbox";
}

/** Lê as assinaturas do dono e, para conta antiga sem acesso, registra a cortesia no banco. */
export async function consultarAcesso(userId: string, ambiente: string = ambienteCobranca()) {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const { data, error } = await chatDb.from("assinaturas")
    .select("status, current_period_end, environment, stripe_subscription_id, price_id").eq("user_id", userId);
  if (error) throw new Error("Não foi possível verificar a assinatura. Tente novamente.");
  const linhas = (data ?? []) as LinhaAcesso[];
  let tipo = avaliarAcesso(linhas, ambiente);
  if (!tipo && !linhas.some((l) => l.stripe_subscription_id.startsWith(PREFIXO_CORTESIA))) {
    const conta = await chatDb.auth.admin.getUserById(userId);
    if (!conta.error && podeReceberCortesia(linhas, conta.data.user?.created_at)) {
      const nova = { user_id: userId, stripe_subscription_id: `${PREFIXO_CORTESIA}${userId}`, stripe_customer_id: PLANO_CORTESIA,
        price_id: PLANO_CORTESIA, status: "active", environment: "live" };
      const gravada = await chatDb.from("assinaturas").insert(nova);
      // 23505: outra requisição acabou de registrar a mesma cortesia.
      if (!gravada.error || gravada.error.code === "23505") {
        linhas.push({ status: "active", current_period_end: null, environment: "live", stripe_subscription_id: nova.stripe_subscription_id });
        tipo = "cortesia";
      } else console.error("cortesia", gravada.error.message);
    }
  }
  return { tipo, linhas };
}

// Evita uma consulta por chamada: liberação vale 60s, recusa 10s (o pagamento libera rápido).
const memoria = new Map<string, { tipo: TipoAcesso | null; ate: number }>();

export async function acessoDaConta(userId: string): Promise<TipoAcesso | null> {
  const salvo = memoria.get(userId);
  if (salvo && salvo.ate > Date.now()) return salvo.tipo;
  const { tipo } = await consultarAcesso(userId);
  if (memoria.size > 500) memoria.clear();
  memoria.set(userId, { tipo, ate: Date.now() + (tipo ? 60_000 : 10_000) });
  return tipo;
}

export async function exigirAcesso(userId: string) {
  const tipo = await acessoDaConta(userId);
  if (!tipo) throw new Error(MENSAGEM_SEM_ACESSO);
  return tipo;
}

/** Para respostas automáticas: sem acesso não roda; falha na consulta não derruba o atendimento. */
export async function automacaoLiberada(userId: string) {
  try {
    return (await acessoDaConta(userId)) !== null;
  } catch (e) {
    console.error("acesso automacao", e instanceof Error ? e.message : e);
    return true;
  }
}

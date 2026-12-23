import type Stripe from "stripe";
import { createStripeClient, type StripeEnv } from "./stripe.server";
import { limiteContasExtras, resumoItensExtras, valorMensalComExtra, valorExtraCentavos, type CanalExtra } from "./contas-extras";
import { ehPlano, PLANO_VOZ, PRECOS_EXTRAS, valorPlano } from "./planos";

export async function assinaturaStripeDoDono(userId: string, environment?: StripeEnv) {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  let query = chatDb.from("assinaturas").select("stripe_subscription_id, environment").eq("user_id", userId).not("stripe_subscription_id", "like", "cortesia:%");
  if (environment) query = query.eq("environment", environment);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("Não foi possível consultar sua assinatura.");
  if (!data?.stripe_subscription_id) return null;
  const env = data.environment as StripeEnv;
  if (env !== "live" && env !== "sandbox") throw new Error("Ambiente de cobrança inválido.");
  const stripe = createStripeClient(env);
  const subscription = await stripe.subscriptions.retrieve(String(data.stripe_subscription_id));
  if (subscription.livemode !== (env === "live")) throw new Error("A configuração de cobrança não corresponde ao ambiente da assinatura.");
  if (subscription.metadata["userId"] && subscription.metadata["userId"] !== userId) throw new Error("Assinatura não vinculada à sua conta.");
  return { stripe, subscription, env };
}

export async function limitesContasDoDono(userId: string) {
  const conta = await assinaturaStripeDoDono(userId);
  const resumo = conta ? resumoItensExtras(conta.subscription.items.data, conta.subscription.status) : { whatsapp: 0, instagram: 0 };
  return { whatsapp: limiteContasExtras(resumo.whatsapp), instagram: limiteContasExtras(resumo.instagram) };
}

export type PreviaContaExtra = { canal: CanalExtra; atualCentavos: number; novoCentavos: number; hojeCentavos: number; quantidade: number; testeGratis: boolean; token: string };
type Cotacao = Omit<PreviaContaExtra, "token" | "testeGratis" | "canal"> & { canal: CanalExtra | "plano_voz";  userId: string; subscriptionId: string; priceId: string; fingerprint: string; prorationDate: number; expires: number; environment: StripeEnv };
const fingerprint = (s: Stripe.Subscription) => JSON.stringify({ status: s.status, items: s.items.data.map((i) => [i.id, i.price.id, i.quantity]).sort(), discounts: s.discounts, tax: s.automatic_tax });
async function assinar(payload: string) {
  const secret = process.env["STRIPE_SECRET_KEY"];
  if (!secret) throw new Error("Cobrança indisponível.");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Buffer.from(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))).toString("base64url");
}
async function lerCotacao(token: string, userId: string): Promise<Cotacao> {
  const [payload, signature] = token.split(".");
  if (!payload || !signature || await assinar(payload) !== signature) throw new Error("Confirmação inválida. Consulte os valores novamente.");
  const c = JSON.parse(Buffer.from(payload, "base64url").toString()) as Cotacao;
  if (c.userId !== userId || c.expires < Date.now()) throw new Error("A confirmação expirou. Consulte os valores novamente.");
  return c;
}
function itensUpgrade(s: Stripe.Subscription, canal: Cotacao["canal"], priceId: string, quantidade: number) {
  if (canal === "plano_voz") {
    const plano = s.items.data.find((i) => ehPlano(i.price.lookup_key));
    if (!plano) throw new Error("Plano atual não encontrado na assinatura.");
    return [{ id: plano.id, price: priceId, quantity: 1 }];
  }
  const item = s.items.data.find((i) => i.price.lookup_key === PRECOS_EXTRAS[canal]);
  return [{ ...(item ? { id: item.id } : { price: priceId }), quantity: quantidade }];
}
async function hoje(stripe: Stripe, s: Stripe.Subscription, canal: Cotacao["canal"], priceId: string, quantidade: number, prorationDate: number) {
  if (s.status === "trialing") return 0;
  const preview = await stripe.invoices.createPreview({ subscription: s.id, subscription_details: {
    items: itensUpgrade(s, canal, priceId, quantidade), proration_date: prorationDate, proration_behavior: "always_invoice",
  } });
  return preview.amount_due;
}
export async function previaExtra(userId: string, environment: StripeEnv, canal: CanalExtra): Promise<PreviaContaExtra> {
  if (canal === "instagram") {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const pronta = await chatDb.rpc("instagram_multicontas_prontas");
    if (pronta.error || pronta.data !== true) throw new Error("A conexão de várias contas do Instagram precisa ser ativada pelo administrador da plataforma antes da contratação. Nenhuma cobrança foi realizada.");
  }
  const conta = await assinaturaStripeDoDono(userId, environment);
  if (!conta) throw new Error("Assine o plano antes de contratar contas extras.");
  const { stripe, subscription: s } = conta;
  const resumo = resumoItensExtras(s.items.data, s.status);
  if (!resumo.base || !["active", "trialing"].includes(s.status) || s.cancel_at_period_end || s.pending_update) throw new Error("Regularize sua assinatura antes de contratar uma conta extra.");
  if (s.items.data.some((i) => i.price.currency !== "brl" || i.price.recurring?.interval !== "month" || i.price.recurring.interval_count !== 1)) throw new Error("Esta assinatura precisa de revisão antes do upgrade mensal.");
  const prices = await stripe.prices.list({ lookup_keys: [PRECOS_EXTRAS[canal]], active: true, limit: 1 });
  const price = prices.data[0];
  if (!price || price.unit_amount !== valorExtraCentavos(canal) || price.currency !== "brl" || price.recurring?.interval !== "month" || price.recurring.interval_count !== 1 || price.livemode !== s.livemode) throw new Error("O adicional de R$ 50/mês ainda não está disponível neste ambiente.");
  const prorationDate = Math.floor(Date.now() / 1000);
  const quantidade = resumo[canal] + 1;
  const c: Cotacao = { userId, subscriptionId: s.id, environment, canal, priceId: price.id, fingerprint: fingerprint(s), prorationDate,
    expires: Date.now() + 10 * 60_000, quantidade, atualCentavos: resumo.mensalCentavos, novoCentavos: valorMensalComExtra(resumo.mensalCentavos, canal),
    hojeCentavos: await hoje(stripe, s, canal, price.id, quantidade, prorationDate) };
  const payload = Buffer.from(JSON.stringify(c)).toString("base64url");
  return { canal, quantidade, atualCentavos: c.atualCentavos, novoCentavos: c.novoCentavos, hojeCentavos: c.hojeCentavos, testeGratis: s.status === "trialing", token: `${payload}.${await assinar(payload)}` };
}
export async function confirmarExtra(userId: string, token: string) {
  const c = await lerCotacao(token, userId);
  if (c.canal === "plano_voz") throw new Error("Confirmação inválida. Consulte os valores novamente.");
  const conta = await assinaturaStripeDoDono(userId, c.environment);
  if (!conta || conta.subscription.id !== c.subscriptionId) throw new Error("Assinatura alterada. Consulte os valores novamente.");
  const { stripe, subscription: s } = conta;
  if (c.canal === "instagram") {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const pronta = await chatDb.rpc("instagram_multicontas_prontas");
    if (pronta.error || pronta.data !== true) throw new Error("A conexão de várias contas do Instagram ainda não está disponível. Nenhuma cobrança foi realizada.");
  }
  const resumo = resumoItensExtras(s.items.data, s.status);
  if (!s.pending_update && resumo[c.canal] === c.quantidade && resumo.mensalCentavos === c.novoCentavos) return { ok: true as const };
  if (s.pending_update || fingerprint(s) !== c.fingerprint || await hoje(stripe, s, c.canal, c.priceId, c.quantidade, c.prorationDate) !== c.hojeCentavos) throw new Error("Sua cobrança mudou. Consulte os valores novamente antes de confirmar.");
  const updated = await stripe.subscriptions.update(s.id, { items: itensUpgrade(s, c.canal, c.priceId, c.quantidade),
    proration_behavior: "always_invoice", proration_date: c.prorationDate, payment_behavior: "pending_if_incomplete",
  }, { idempotencyKey: `extra-${await assinar(token)}` });
  if (updated.pending_update) throw new Error("O pagamento precisa de confirmação. Regularize a fatura em Gerenciar assinatura; a conta extra será liberada após o pagamento.");
  return { ok: true as const };
}

export type PreviaPlanoVoz = { atualCentavos: number; novoCentavos: number; hojeCentavos: number; testeGratis: boolean; token: string };

async function assinaturaParaTroca(userId: string, environment: StripeEnv) {
  if (!(await import("./voz.server")).vozAtiva()) throw new Error("O plano com ligações ainda não está disponível.");
  const conta = await assinaturaStripeDoDono(userId, environment);
  if (!conta) throw new Error("Assine um plano antes de trocar.");
  return conta;
}

/** Valores da troca do plano atual pelo plano com ligações, mantendo os adicionais. Nada é cobrado aqui. */
export async function previaPlanoVoz(userId: string, environment: StripeEnv): Promise<PreviaPlanoVoz> {
  const { stripe, subscription: s } = await assinaturaParaTroca(userId, environment);
  const resumo = resumoItensExtras(s.items.data, s.status);
  if (!resumo.base || !["active", "trialing"].includes(s.status) || s.cancel_at_period_end || s.pending_update) throw new Error("Regularize sua assinatura antes de trocar de plano.");
  if (resumo.base.price.lookup_key === PLANO_VOZ) throw new Error("Sua conta já está no plano com ligações.");
  const price = (await stripe.prices.list({ lookup_keys: [PLANO_VOZ], active: true, limit: 1 })).data[0];
  if (!price || price.unit_amount !== valorPlano(PLANO_VOZ) * 100 || price.currency !== "brl" || price.recurring?.interval !== "month" || price.recurring.interval_count !== 1 || price.livemode !== s.livemode) throw new Error("O plano com ligações ainda não está disponível neste ambiente.");
  const prorationDate = Math.floor(Date.now() / 1000);
  const c: Cotacao = { userId, subscriptionId: s.id, environment, canal: "plano_voz", priceId: price.id, fingerprint: fingerprint(s), prorationDate,
    expires: Date.now() + 10 * 60_000, quantidade: 1, atualCentavos: resumo.mensalCentavos,
    novoCentavos: resumo.mensalCentavos - (resumo.base.price.unit_amount ?? 0) + price.unit_amount,
    hojeCentavos: await hoje(stripe, s, "plano_voz", price.id, 1, prorationDate) };
  const payload = Buffer.from(JSON.stringify(c)).toString("base64url");
  return { atualCentavos: c.atualCentavos, novoCentavos: c.novoCentavos, hojeCentavos: c.hojeCentavos, testeGratis: s.status === "trialing", token: `${payload}.${await assinar(payload)}` };
}

export async function confirmarPlanoVoz(userId: string, token: string) {
  const c = await lerCotacao(token, userId);
  if (c.canal !== "plano_voz") throw new Error("Confirmação inválida. Consulte os valores novamente.");
  const { stripe, subscription: s } = await assinaturaParaTroca(userId, c.environment);
  if (s.id !== c.subscriptionId) throw new Error("Assinatura alterada. Consulte os valores novamente.");
  if (!s.pending_update && resumoItensExtras(s.items.data, s.status).base?.price.lookup_key === PLANO_VOZ) return { ok: true as const };
  if (s.pending_update || fingerprint(s) !== c.fingerprint || await hoje(stripe, s, "plano_voz", c.priceId, 1, c.prorationDate) !== c.hojeCentavos) throw new Error("Sua cobrança mudou. Consulte os valores novamente antes de confirmar.");
  const updated = await stripe.subscriptions.update(s.id, { items: itensUpgrade(s, "plano_voz", c.priceId, 1),
    proration_behavior: "always_invoice", proration_date: c.prorationDate, payment_behavior: "pending_if_incomplete",
  }, { idempotencyKey: `plano-${await assinar(token)}` });
  if (updated.pending_update) throw new Error("O pagamento precisa de confirmação. Regularize a fatura em Gerenciar assinatura; o novo plano será liberado após o pagamento.");
  return { ok: true as const };
}

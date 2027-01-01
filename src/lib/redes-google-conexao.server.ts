// Conexão do YouTube e do Google Meu Negócio (somente servidor). Separada da conexão do Google Agenda.
import { chatDb } from "@/integrations/supabase/chat-db.server";
import { decryptApiKey, encryptApiKey } from "@/lib/whatsapp-ai.server";
import { ErroRede } from "./publicacoes-regras";
import { erroGoogle, ESCOPOS, NOMES_SERVICO, permissoesCompletas, type CorpoErroGoogle, type ServicoGoogle } from "./redes-google-regras";

export const REDIRECT_REDES = "https://app.omniasyn.com/api/public/google-redes/callback";
export const COOKIE_CONEXAO = "omniasyn_google_redes";
const TABELA = "google_redes_conexoes";
const NAO_ATIVADO = "Esta conexão ainda não foi ativada no banco de dados.";
const ausente = (e: { code?: string } | null) => Boolean(e && ["42P01", "PGRST205"].includes(e.code ?? ""));

type Linha = {
  user_id: string; servico: ServicoGoogle; email: string | null; access_ciphertext: string; refresh_ciphertext: string;
  expires_at: string; conta_id: string | null; conta_nome: string; conta_dados: Record<string, unknown>;
};
export type ContaGoogle = { id: string; nome: string; detalhe: string; dados: Record<string, unknown> };

// --- Estado do pedido: assinado, com validade e preso ao navegador que começou ---
async function assinar(texto: string) {
  const chave = await crypto.subtle.importKey("raw", new TextEncoder().encode(process.env["GOOGLE_OAUTH_CLIENT_SECRET"]!), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Buffer.from(await crypto.subtle.sign("HMAC", chave, new TextEncoder().encode(texto))).toString("base64url");
}
export async function criarEstado(userId: string, servico: ServicoGoogle, codigo: string, agora = Date.now()) {
  const corpo = `${userId}.${servico}.${agora + 10 * 60_000}`;
  return `${corpo}.${await assinar(`redes|${corpo}|${codigo}`)}`;
}
export async function lerEstado(estado: string, codigo: string | undefined, agora = Date.now()) {
  const [userId, servico, validade, assinatura] = estado.split(".");
  if (!userId || !codigo || !assinatura || (servico !== "youtube" && servico !== "google_negocio") || !(Number(validade) > agora)) return null;
  return (await assinar(`redes|${userId}.${servico}.${validade}|${codigo}`)) === assinatura ? { userId, servico: servico as ServicoGoogle } : null;
}

export function enderecoConexao(servico: ServicoGoogle, state: string) {
  // Sem include_granted_scopes: a tela do Google mostra só as permissões desta rede.
  const q = new URLSearchParams({
    client_id: process.env["GOOGLE_OAUTH_CLIENT_ID"]!, redirect_uri: REDIRECT_REDES, response_type: "code",
    scope: [...ESCOPOS[servico], "openid", "email"].join(" "), access_type: "offline", prompt: "consent select_account", state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

/** Chamada às APIs do Google com erro já traduzido. O código de acesso vai só no cabeçalho. */
export async function chamarGoogle<T>(servico: ServicoGoogle, token: string, url: string, init: { method?: string; corpo?: unknown } = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(url, {
      method: init.method ?? "GET", signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${token}`, ...(init.corpo === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(init.corpo === undefined ? {} : { body: JSON.stringify(init.corpo) }),
    });
  } catch {
    throw new ErroRede(`O ${NOMES_SERVICO[servico]} não respondeu. ${init.method && init.method !== "GET" ? "Confira lá se já foi publicado antes de tentar de novo." : "Tente novamente."}`, "sem_resposta");
  }
  const corpo = (await r.json().catch(() => null)) as unknown;
  if (!r.ok) throw erroGoogle(servico, corpo as CorpoErroGoogle | null, r.status);
  return (corpo ?? {}) as T;
}

async function pedirToken(campos: Record<string, string>) {
  return fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(20_000),
    body: new URLSearchParams({ client_id: process.env["GOOGLE_OAUTH_CLIENT_ID"]!, client_secret: process.env["GOOGLE_OAUTH_CLIENT_SECRET"]!, ...campos }),
  });
}

async function lerLinha(userId: string, servico: ServicoGoogle): Promise<Linha | null> {
  const { data, error } = await chatDb.from(TABELA).select("*").eq("user_id", userId).eq("servico", servico).maybeSingle();
  if (error) throw new ErroRede(ausente(error) ? NAO_ATIVADO : "Não foi possível consultar a conexão. Tente novamente.", ausente(error) ? "definitivo" : "temporario");
  return data as unknown as Linha | null;
}

async function tokenDaLinha(l: Linha): Promise<string> {
  if (Date.parse(l.expires_at) > Date.now() + 60_000) return decryptApiKey(l.access_ciphertext);
  const nome = NOMES_SERVICO[l.servico];
  const r = await pedirToken({ refresh_token: await decryptApiKey(l.refresh_ciphertext), grant_type: "refresh_token" })
    .catch(() => { throw new ErroRede("O Google não respondeu. Tente novamente.", "temporario"); });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!r.ok || !j.access_token) {
    // Retirada no Google (ou vencida): os códigos não servem mais e não ficam guardados. A condição evita apagar uma conexão refeita agora.
    if (j.error === "invalid_grant") await chatDb.from(TABELA).delete().eq("user_id", l.user_id).eq("servico", l.servico).eq("refresh_ciphertext", l.refresh_ciphertext);
    if (j.error === "invalid_grant") throw new ErroRede(`A autorização do ${nome} não vale mais. Conecte novamente em Configurações.`, "definitivo");
    console.error("google redes renovar", l.servico, r.status, j.error);
    throw new ErroRede(`Não foi possível acessar o ${nome} agora. Tente novamente.`, "temporario");
  }
  await chatDb.from(TABELA).update({
    access_ciphertext: await encryptApiKey(j.access_token), expires_at: new Date(Date.now() + (j.expires_in ?? 3600) * 1000).toISOString(),
  } as never).eq("user_id", l.user_id).eq("servico", l.servico);
  return j.access_token;
}

/** Acesso válido à conta escolhida; renova quando vence. */
export async function tokenRedeGoogle(userId: string, servico: ServicoGoogle) {
  const l = await lerLinha(userId, servico);
  if (!l) throw new ErroRede(`Conecte o ${NOMES_SERVICO[servico]} em Configurações.`, "definitivo");
  if (!l.conta_id) throw new ErroRede("Escolha a empresa em Configurações antes de continuar.", "definitivo");
  return { token: await tokenDaLinha(l), contaId: l.conta_id, nome: l.conta_nome, dados: l.conta_dados ?? {} };
}

async function canais(token: string): Promise<ContaGoogle[]> {
  const r = await chamarGoogle<{ items?: { id: string; snippet?: { title?: string; customUrl?: string } }[] }>("youtube", token, "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true");
  return (r.items ?? []).map((c) => ({ id: c.id, nome: c.snippet?.title ?? "Canal", detalhe: c.snippet?.customUrl ?? "", dados: { usuario: c.snippet?.customUrl ?? null } }));
}

type Local = { name: string; title?: string; storefrontAddress?: { addressLines?: string[]; locality?: string }; metadata?: { mapsUri?: string; newReviewUri?: string; hasVoiceOfMerchant?: boolean } };
async function empresas(token: string): Promise<ContaGoogle[]> {
  const paginas = async <T>(url: string, campo: string) => {
    const itens: T[] = [];
    let pagina = "";
    // Teto de páginas: uma resposta estranha não pode prender o servidor.
    for (let i = 0; i < 20; i++) {
      const r = await chamarGoogle<Record<string, unknown>>("google_negocio", token, `${url}${pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ""}`);
      itens.push(...((r[campo] as T[] | undefined) ?? []));
      pagina = String(r["nextPageToken"] ?? "");
      if (!pagina) break;
    }
    return itens;
  };
  const contas = await paginas<{ name: string }>("https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20", "accounts");
  const lista = new Map<string, ContaGoogle>();
  for (const conta of contas) {
    const locais = await paginas<Local>(`https://mybusinessbusinessinformation.googleapis.com/v1/${conta.name}/locations?pageSize=100&readMask=name,title,storefrontAddress,metadata`, "locations");
    for (const l of locais) {
      const id = l.name.replace(/^.*locations\//, "");
      if (lista.has(id)) continue;
      lista.set(id, {
        id, nome: l.title ?? "Empresa", detalhe: [l.storefrontAddress?.addressLines?.[0], l.storefrontAddress?.locality].filter(Boolean).join(", "),
        dados: { contaPai: conta.name, mapsUri: l.metadata?.mapsUri ?? null, linkAvaliacao: l.metadata?.newReviewUri ?? null, verificada: l.metadata?.hasVoiceOfMerchant ?? null },
      });
    }
  }
  return [...lista.values()];
}
const listarContas = (servico: ServicoGoogle, token: string) => (servico === "youtube" ? canais(token) : empresas(token));

export async function contasDaConexao(userId: string, servico: ServicoGoogle) {
  const l = await lerLinha(userId, servico);
  if (!l) throw new Error(`Conecte o ${NOMES_SERVICO[servico]} primeiro.`);
  return listarContas(servico, await tokenDaLinha(l));
}

export async function gravarConta(userId: string, servico: ServicoGoogle, contaId: string) {
  // A lista vem do Google de novo: o que a tela manda é só o identificador.
  const conta = (await contasDaConexao(userId, servico)).find((c) => c.id === contaId);
  if (!conta) throw new Error("Esta conta não está disponível na sua conexão do Google.");
  const { error } = await chatDb.from(TABELA).update({ conta_id: conta.id, conta_nome: conta.nome, conta_dados: conta.dados, atualizado_em: new Date().toISOString() } as never)
    .eq("user_id", userId).eq("servico", servico);
  if (error) throw new Error("Não foi possível salvar a escolha. Tente novamente.");
  return { id: conta.id, nome: conta.nome };
}

export async function situacaoConexao(userId: string, servico: ServicoGoogle) {
  const vazio = { conectado: false, email: null as string | null, conta: null as { id: string; nome: string } | null, aviso: null as string | null };
  try {
    const l = await lerLinha(userId, servico);
    return l ? { conectado: true, email: l.email, conta: l.conta_id ? { id: l.conta_id, nome: l.conta_nome } : null, aviso: null as string | null } : vazio;
  } catch (e) { return { ...vazio, aviso: e instanceof Error ? e.message : "Não foi possível consultar a conexão." }; }
}

/**
 * Retirar a permissão no Google derruba o aplicativo inteiro para aquela conta Google, inclusive a Agenda.
 * Por isso só acontece quando nenhuma outra conexão usa o mesmo e-mail. Chamar depois de apagar a conexão.
 */
export async function revogarSeLivre(userId: string, email: string | null, token: string | null): Promise<boolean> {
  if (!token) return false;
  const usos = await Promise.all([
    // Sem e-mail gravado não dá para comparar: conta como em uso.
    chatDb.from("google_calendar_conexoes").select("user_id").eq("user_id", userId).is("email_google", null).limit(1),
    ...(email ? [chatDb.from("google_calendar_conexoes").select("user_id").eq("email_google", email).limit(1), chatDb.from(TABELA).select("user_id").eq("email", email).limit(1)]
      : [chatDb.from(TABELA).select("user_id").eq("user_id", userId).limit(1)]),
  ]);
  if (usos.some((u) => (u.error ? !ausente(u.error) : (u.data ?? []).length > 0))) return false;
  const r = await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token }), signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  return Boolean(r?.ok);
}

export async function desconectar(userId: string, servico: ServicoGoogle) {
  const l = await lerLinha(userId, servico);
  if (!l) return { revogado: true };
  // Primeiro o nome da conta e o histórico de publicações desta rede; se falhar, nada fica pela metade.
  const limpeza = await chatDb.from("redes_contas").delete().eq("user_id", userId).eq("rede", servico);
  const { error } = limpeza.error ? limpeza : await chatDb.from(TABELA).delete().eq("user_id", userId).eq("servico", servico);
  if (error) throw new Error("Não foi possível desconectar. Tente novamente.");
  return { revogado: await revogarSeLivre(userId, l.email, await decryptApiKey(l.refresh_ciphertext).catch(() => null)) };
}

export type ResultadoConexao = "ok" | "escolher" | "permissao" | "sem_canal" | "erro";
/** Troca o código do Google pela conexão. Só grava quando está tudo certo. */
export async function concluirConexao(userId: string, servico: ServicoGoogle, code: string): Promise<ResultadoConexao> {
  const r = await pedirToken({ code, redirect_uri: REDIRECT_REDES, grant_type: "authorization_code" }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; id_token?: string; error?: string } | null;
  if (!r?.ok || !j?.access_token || !j.refresh_token) { console.error("google redes token", servico, r?.status, j?.error); return "erro"; }
  let email: string | null = null;
  try { email = (JSON.parse(Buffer.from(j.id_token!.split(".")[1]!, "base64url").toString()) as { email?: string }).email ?? null; } catch { /* sem e-mail */ }
  if (!permissoesCompletas(servico, j.scope)) { await revogarSeLivre(userId, email, j.refresh_token); return "permissao"; }

  const anterior = await lerLinha(userId, servico);
  let contas: ContaGoogle[] = [], falhou = false;
  try { contas = await listarContas(servico, j.access_token); }
  catch (e) {
    console.error("google redes contas", servico, e instanceof Error ? e.message : "falha");
    falhou = true;
    // A empresa pode ser escolhida depois; sem canal não há o que conectar.
    if (servico === "youtube") { await revogarSeLivre(userId, email, j.refresh_token); return "erro"; }
  }
  if (servico === "youtube" && !contas.length) { await revogarSeLivre(userId, email, j.refresh_token); return "sem_canal"; }
  // Lista fora do ar ao reconectar: mantém a empresa, para não cancelar o que está agendado.
  if (falhou && email && anterior?.email === email && anterior.conta_id) contas = [{ id: anterior.conta_id, nome: anterior.conta_nome, detalhe: "", dados: anterior.conta_dados }];
  const mesma = anterior?.email === email ? contas.find((c) => c.id === anterior?.conta_id) : undefined;
  const conta = mesma ?? (contas.length === 1 ? contas[0] : undefined);
  const { error } = await chatDb.from(TABELA).upsert({
    user_id: userId, servico, email, access_ciphertext: await encryptApiKey(j.access_token), refresh_ciphertext: await encryptApiKey(j.refresh_token),
    expires_at: new Date(Date.now() + (j.expires_in ?? 3600) * 1000).toISOString(),
    conta_id: conta?.id ?? null, conta_nome: conta?.nome ?? "", conta_dados: conta?.dados ?? {}, atualizado_em: new Date().toISOString(),
  } as never, { onConflict: "user_id,servico" });
  if (error) { console.error("google redes salvar", error.message); return "erro"; }
  return conta ? "ok" : "escolher";
}

const DIA = 86_400_000;
/** O YouTube exige conferir a autorização e renovar os dados guardados a cada 30 dias; aqui é a cada 7. Poucas por rodada. */
export async function revisarConexoes(limite = 3) {
  const { data, error } = await chatDb.from(TABELA).select("*").lt("atualizado_em", new Date(Date.now() - 7 * DIA).toISOString()).order("atualizado_em", { ascending: true }).limit(limite);
  if (error) return;
  for (const l of (data ?? []) as unknown as Linha[]) {
    const gravar = (campos: Record<string, unknown>) => chatDb.from(TABELA).update(campos as never).eq("user_id", l.user_id).eq("servico", l.servico);
    try {
      const conta = (await listarContas(l.servico, await tokenDaLinha(l))).find((c) => c.id === l.conta_id);
      await gravar({ atualizado_em: new Date().toISOString(), ...(conta ? { conta_nome: conta.nome, conta_dados: conta.dados } : {}) });
    } catch (e) {
      console.error("google redes revisar", l.servico, e instanceof Error ? e.message : "falha");
      // Tenta de novo amanhã, sem travar as próximas da fila.
      await gravar({ atualizado_em: new Date(Date.now() - 6 * DIA).toISOString() });
    }
  }
  // Conta do YouTube sem conexão há 25 dias: o nome e o histórico também saem.
  await chatDb.from("redes_contas").delete().eq("rede", "youtube").eq("ativa", false).lt("atualizada_em", new Date(Date.now() - 25 * DIA).toISOString());
}

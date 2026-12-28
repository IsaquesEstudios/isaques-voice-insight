// Recepcionista IA: monta o que o atendente recebe em cada linha e grava na regra de entrada do LiveKit.
import { lerAgente } from "./agente-ligacao.server";
import { cortarConhecimento } from "./ligacao-ia";

export type LinhaRecepcao = {
  user_id: string; sip_trunk_id: string; telefone: string | null; nome: string | null; usar_ia: boolean; saudacao: string;
  /** Agente que atende. Sem ele, vale o texto e a voz salvos antes na linha. */
  id_assistente?: string | null; prompt?: string | null; voz_id?: string | null;
  numeros_transferencia: Record<string, string>; numero_transferencia_padrao: string | null;
};
export const SQL_RECEPCAO = "Para escolher o agente da recepcionista, rode no banco externo o SQL docs/migrations/20261229_recepcionista_agente.sql.";
export const semColunaAgente = (erro: { message?: string } | null) => !!erro && /id_assistente/i.test(erro.message ?? "");

/** Grava na linha o agente como ele está agora. */
export async function aplicarRecepcao(l: LinhaRecepcao) {
  if (!l.telefone) return;
  const a = l.id_assistente ? await lerAgente(l.user_id, l.id_assistente) : null;
  if (l.id_assistente && !a) throw new Error("Agente de IA não encontrado.");
  await configurarReceptivoLivekit({
    telefone: l.telefone,
    metadata: {
      usar_ia: l.usar_ia, saudacao: l.saudacao,
      ...(a ? { prompt: cortarConhecimento(a.prompt), ...a.voz, agente: a.agente.nome, idioma: a.agente.idioma } : { prompt: l.prompt ?? "", voz_id: l.voz_id ?? null }),
      numeros_transferencia: l.numeros_transferencia, numero_transferencia_padrao: l.numero_transferencia_padrao,
      numero_do_cliente: l.telefone, sip_trunk_id: l.sip_trunk_id,
    },
  });
}

/** Linhas que este agente atende. Antes do SQL novo, nenhuma. */
export async function linhasDoAgente(userId: string, agenteId: string): Promise<LinhaRecepcao[]> {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  // A coluna não consta nos tipos gerados.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (chatDb as any).from("atendentes_ia").select("*").eq("user_id", userId).eq("id_assistente", agenteId);
  if (semColunaAgente(error)) return [];
  if (error) throw new Error("Não foi possível conferir a Recepcionista IA. Tente novamente.");
  return (data ?? []) as LinhaRecepcao[];
}

/** O agente mudou: as linhas que ele atende passam a usar a versão nova. */
export async function atualizarRecepcao(userId: string, agenteId: string) {
  try {
    const linhas = (await linhasDoAgente(userId, agenteId)).filter((l) => l.telefone);
    if (!linhas.length) return;
    const { linhaDaConta, numeroDeOutraConta } = await import("./linha-sip.server");
    for (const l of linhas) {
      // O número pode ter saído da conta depois de salvo aqui.
      const dona = await linhaDaConta(userId, l.sip_trunk_id);
      if (dona?.telefone === l.telefone && !(await numeroDeOutraConta(userId, l.telefone!))) await aplicarRecepcao(l);
    }
  } catch (e) {
    console.error("recepcionista", e instanceof Error ? e.message : e);
    throw new Error("O agente foi salvo, mas a Recepcionista IA ainda atende com a versão anterior. Salve de novo em alguns minutos.");
  }
}

/** Garante o tronco de entrada do número e a regra que leva a chamada para a IA. */
async function configurarReceptivoLivekit(opts: {
  telefone: string;
  metadata: Record<string, unknown>;
}): Promise<void> {
  const { getLivekitEnv, livekitHttpUrl, signLivekitJwt } = await import("@/lib/livekit.server");
  const env = getLivekitEnv();
  const base = livekitHttpUrl(env.url);

  // O token de serviço precisa do grant SIP admin, que signLivekitJwt não emite.
  const { SignJWT } = await import("jose");
  const now = Math.floor(Date.now() / 1000);
  const jwt = await new SignJWT({
    video: { roomCreate: true, roomAdmin: true, roomList: true },
    sip: { admin: true, call: true },
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(env.apiKey)
    .setSubject(env.apiKey)
    .setIssuedAt(now)
    .setExpirationTime(now + 300)
    .sign(new TextEncoder().encode(env.apiSecret));
  void signLivekitJwt;

  const twirp = async (method: string, body: unknown): Promise<Record<string, unknown>> => {
    const res = await fetch(`${base}/twirp/livekit.SIP/${method}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const texto = await res.text();
    if (!res.ok) throw new Error(`${method} (${res.status}): ${texto.slice(0, 200)}`);
    return texto ? (JSON.parse(texto) as Record<string, unknown>) : {};
  };

  type Trunk = { sip_trunk_id: string; numbers?: string[] };
  const entradas = ((await twirp("ListSIPInboundTrunk", {})).items ?? []) as Trunk[];
  let inboundId = entradas.find((t) => (t.numbers ?? []).includes(opts.telefone))?.sip_trunk_id;

  if (!inboundId) {
    const criado = await twirp("CreateSIPInboundTrunk", {
      trunk: {
        name: `omniasyn-inbound-${opts.telefone}`,
        numbers: [opts.telefone],
        krisp_enabled: true,
      },
    });
    inboundId = String(criado.sip_trunk_id ?? "");
  }
  if (!inboundId) throw new Error("LiveKit não devolveu o tronco de entrada.");

  type Regra = { sip_dispatch_rule_id: string; trunk_ids?: string[] } & Record<string, unknown>;
  const regras = ((await twirp("ListSIPDispatchRule", {})).items ?? []) as Regra[];
  const antigas = regras.filter((r) => (r.trunk_ids ?? []).includes(inboundId));
  const nova = { trunk_ids: [inboundId], name: `atendente-${opts.telefone}`, metadata: JSON.stringify(opts.metadata), rule: { dispatch_rule_individual: { room_prefix: "call-" } } };
  // Trocar a regra deixa o número um instante sem atender: só troca quando algo mudou.
  if (antigas.length === 1 && antigas[0]!["name"] === nova.name && antigas[0]!["metadata"] === nova.metadata) return;
  for (const r of antigas) await twirp("DeleteSIPDispatchRule", { sip_dispatch_rule_id: r.sip_dispatch_rule_id });

  await twirp("CreateSIPDispatchRule", nova).catch(async (erro) => {
    // O serviço não aceita duas regras no mesmo número: se a nova falhar, devolve a antiga para o telefone não ficar mudo.
    for (const { sip_dispatch_rule_id: _id, ...regra } of antigas) {
      void _id;
      await twirp("CreateSIPDispatchRule", regra).catch((e) => console.error("restaurar atendimento", e instanceof Error ? e.message : e));
    }
    throw erro;
  });
}

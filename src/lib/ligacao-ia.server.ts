// Ligação feita pela IA, discada pelo próprio painel. O atendente entra na sala e conduz a conversa.
import { adicionalVoz, preencherNome, type LigacaoIa } from "./ligacao-ia";

/** A sala leva a configuração inteira; o LiveKit aceita até 64 KB. */
const LIMITE_CONHECIMENTO = 20_000;

export async function ligarComIa(userId: string, d: Omit<LigacaoIa, "contexto" | "transferencia"> & Partial<LigacaoIa>, conhecimento = "", esperaAtendente = 10_000) {
  const { autorizarLigacao, bancoVoz, encerrarChamada, vozAtiva } = await import("./voz.server");
  const banco = await bancoVoz();
  const { data: linha, error } = await banco.from("configuracoes_sip").select("livekit_trunk_id, sip_trunk_id").eq("id", d.id_configuracao_sip).eq("user_id", userId).maybeSingle();
  if (error) return { ok: false as const, erro: "Não foi possível conferir a linha. Tente novamente." };
  const tronco = (linha?.livekit_trunk_id ?? linha?.sip_trunk_id) as string | null | undefined;
  if (!linha) return { ok: false as const, erro: "Número de origem não encontrado nesta conta." };
  if (!tronco) return { ok: false as const, erro: "Este número ainda não tem tronco de saída. Cadastre-o novamente em Números." };

  const numero = d.telefone_destino.replace(/\D/g, "");
  if (vozAtiva()) {
    const { data: recusas, error: falha } = await banco.from("voz_chamadas").select("id").eq("user_id", userId).eq("numero", numero).eq("resultado", "nao_ligar").limit(1);
    if (falha) return { ok: false as const, erro: "Não foi possível conferir este contato. Tente novamente." };
    if (recusas?.length) return { ok: false as const, erro: "Esta pessoa pediu para não receber ligações da IA. Se precisar, ligue você mesmo." };
  }

  const { createLivekitRoom, createLivekitSipParticipant, deleteLivekitRoom, getLivekitEnv, listLivekitParticipants } = await import("./livekit.server");
  let env: ReturnType<typeof getLivekitEnv>;
  try {
    env = getLivekitEnv();
  } catch {
    return { ok: false as const, erro: "O serviço de voz ainda não está configurado neste painel." };
  }
  const sala = `ligacao-ia-${crypto.randomUUID()}`;
  const identidade = `telefone-${numero}`;
  const objetivo = preencherNome(d.objetivo, d.nome);
  const autorizada = await autorizarLigacao(userId, { linhaId: d.id_configuracao_sip, destino: d.telefone_destino, origem: "ia", sala, identidade, adicional: adicionalVoz(d.voz_id), objetivo });
  if (autorizada && !autorizada.ok) return { ok: false as const, erro: autorizada.erro };

  const config = {
    tipo: "saida", nome: d.nome, objetivo, sucesso: preencherNome(d.sucesso, d.nome), contexto: d.contexto ?? "", conhecimento: conhecimento.slice(0, LIMITE_CONHECIMENTO),
    saudacao: preencherNome(d.saudacao, d.nome), voz_id: d.voz_id, velocidade: d.velocidade, jeito: d.jeito, numero_transferencia_padrao: d.transferencia || null,
  };
  try {
    // A sala espera o atendente gravar o resultado depois que a pessoa desliga.
    await createLivekitRoom(env, sala, JSON.stringify(config), { emptyTimeout: 60, maxParticipants: 4, departureTimeout: 60 });
    // Só disca com a IA já na sala: com o atendente desligado, a pessoa ouviria silêncio.
    const limite = Date.now() + esperaAtendente;
    while (!(await listLivekitParticipants(env, sala)).some((p) => p.kind === "AGENT")) {
      if (Date.now() > limite) throw new Error("ATENDENTE_AUSENTE");
      await new Promise((r) => setTimeout(r, Math.min(500, esperaAtendente)));
    }
    await createLivekitSipParticipant(env, { trunkId: tronco, numero: d.telefone_destino, room: sala, identity: identidade, nome: d.nome || d.telefone_destino, ...(autorizada ? { maxSegundos: autorizada.maxSegundos } : {}) });
  } catch (e) {
    console.error("Ligação com IA falhou:", e instanceof Error ? e.message : e);
    await deleteLivekitRoom(env, sala).catch(() => undefined);
    if (autorizada) await encerrarChamada(autorizada.id).catch(() => undefined);
    const detalhe = e instanceof Error ? e.message : "";
    if (detalhe === "ATENDENTE_AUSENTE") return { ok: false as const, erro: "O atendente de voz não está respondendo agora. Ninguém foi chamado e nada foi cobrado. Tente em alguns minutos." };
    return { ok: false as const, erro: /trunk|not found|404/i.test(detalhe) ? "O tronco deste número não foi encontrado no serviço de voz. Cadastre o número novamente." : "A operadora não completou a discagem. Confira o número de destino." };
  }
  return { ok: true as const, sala, id: autorizada?.id ?? null };
}

/** Desliga só o telefone: a IA continua na sala o tempo de gravar o resumo e depois a encerra. */
export async function desligarIa(userId: string, id: string) {
  const { bancoVoz } = await import("./voz.server");
  const { data: c, error } = await (await bancoVoz()).from("voz_chamadas").select("sala, identidade").eq("id", id).eq("user_id", userId).eq("origem", "ia").maybeSingle();
  if (error || !c) return { ok: false as const, erro: "Ligação não encontrada." };
  const { getLivekitEnv, removeLivekitParticipant } = await import("./livekit.server");
  await removeLivekitParticipant(getLivekitEnv(), c.sala as string, c.identidade as string);
  return { ok: true as const };
}

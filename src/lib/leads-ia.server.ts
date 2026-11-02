// Cria ou atualiza o lead a partir dos dados que o atendente de IA capturou.
// Os leads só nascem por aqui: não há mais cadastro manual nas conversas.

type Db = {
  from: (t: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
};

export type LeadDoAtendente = {
  userId: string;
  origem: "whatsapp" | "site" | "ligacao" | "reuniao";
  whatsapp?: string | null;
  telefone?: string | null;
  email?: string | null;
  nome?: string | null;
  agenteId: string | null;
  agenteNome: string | null;
  conversaId?: string | null;
  dados: Record<string, string>;
};

/** Pega nome/e-mail/telefone dos campos capturados, quando o atendente pediu esses dados. */
export function camposBasicos(dados: Record<string, string>) {
  const achar = (re: RegExp) => {
    const k = Object.keys(dados).find((c) => re.test(c.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()));
    const v = k ? String(dados[k] ?? "").trim() : "";
    return v || null;
  };
  return { nome: achar(/^nome/), email: achar(/e-?mail/), telefone: achar(/telefone|celular|whats/) };
}

export async function salvarLeadDoAtendente(db: Db, l: LeadDoAtendente) {
  const b = camposBasicos(l.dados);
  const whatsapp = l.whatsapp?.replace(/\D/g, "") || null;
  const chave = whatsapp ? { col: "whatsapp", val: whatsapp } : b.email ?? l.email ? { col: "email", val: (b.email ?? l.email)! } : null;

  let existente: { id: string; dados?: Record<string, string> | null } | null = null;
  if (chave) {
    const r = await db.from("leads").select("id").eq("user_id", l.userId).eq(chave.col, chave.val).limit(1).maybeSingle();
    existente = r.data ?? null;
  }

  const base = {
    nome: b.nome ?? l.nome ?? null,
    email: b.email ?? l.email ?? null,
    telefone: b.telefone ?? l.telefone ?? whatsapp,
    whatsapp,
    origem: l.origem,
    updated_at: new Date().toISOString(),
  };
  const extras = { dados: l.dados, agente_id: l.agenteId, agente_nome: l.agenteNome, conversa_id: l.conversaId ?? null };

  const gravar = (valores: Record<string, unknown>) =>
    existente
      ? db.from("leads").update(valores).eq("id", existente.id).eq("user_id", l.userId)
      : db.from("leads").insert({ ...valores, user_id: l.userId, status: "novo" });

  const semVazios = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null));
  const r = await gravar(semVazios({ ...base, ...extras }));
  // Banco ainda sem as colunas novas: salva só o básico.
  if (r.error) await gravar(semVazios(base));
}

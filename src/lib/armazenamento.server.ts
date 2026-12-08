import { chatDb } from "@/integrations/supabase/chat-db.server";
import { DIAS_RETENCAO, MODO_PADRAO, normalizarModo, type ModoOtimizacao } from "./armazenamento";

export type UsoArmazenamento = {
  /** false enquanto a medição não estiver instalada no banco. */
  disponivel: boolean;
  textoBytes: number;
  midiaBytes: number;
  usadoBytes: number;
  modo: ModoOtimizacao;
};

export async function lerArmazenamento(userId: string): Promise<UsoArmazenamento> {
  const [uso, config] = await Promise.all([
    chatDb.rpc("armazenamento_uso", { p_user_id: userId }),
    chatDb.from("armazenamento_config").select("modo").eq("user_id", userId).maybeSingle(),
  ]);
  const modo = normalizarModo(config.data?.modo);
  if (uso.error) {
    console.error("armazenamento_uso:", uso.error.message);
    return { disponivel: false, textoBytes: 0, midiaBytes: 0, usadoBytes: 0, modo };
  }
  const linha = (Array.isArray(uso.data) ? uso.data[0] : uso.data) as { texto_bytes?: number | string; midia_bytes?: number | string } | null;
  const textoBytes = Number(linha?.texto_bytes ?? 0) || 0;
  const midiaBytes = Number(linha?.midia_bytes ?? 0) || 0;
  return { disponivel: true, textoBytes, midiaBytes, usadoBytes: textoBytes + midiaBytes, modo };
}

export async function gravarModo(userId: string, modo: ModoOtimizacao) {
  const { error } = await chatDb
    .from("armazenamento_config")
    .upsert({ user_id: userId, modo, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) {
    console.error("armazenamento_config:", error.message);
    throw new Error("Não foi possível salvar a forma de otimização. Tente novamente.");
  }
}

/** Remove do painel os dados antigos de todas as contas; o banco limita a uma execução por dia. */
export async function limparArmazenamento() {
  const { data, error } = await chatDb.rpc("armazenamento_limpar", { p_dias: DIAS_RETENCAO, p_modo_padrao: MODO_PADRAO });
  if (error) throw new Error(error.message);
  return data as { executado: boolean };
}

import { supabaseAdmin } from "@/integrations/supabase/admin.server";

// Tabela do banco externo — não consta nos tipos gerados do projeto.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const linhas = () => (supabaseAdmin as any).from("configuracoes_sip");
const digitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");

/** O número já está cadastrado em outra conta? Falha de leitura bloqueia: na dúvida, não mexe no número de ninguém. */
export async function numeroDeOutraConta(userId: string, telefone: string): Promise<boolean> {
  const d = digitos(telefone);
  const { data, error } = await linhas().select("user_id").in("telefone_associado", [`+${d}`, d]).neq("user_id", userId).limit(1);
  if (error) throw new Error("Não foi possível conferir o número. Tente novamente.");
  return Boolean(data?.length);
}

/** Linha da própria conta com este tronco; null quando não existe. */
export async function linhaDaConta(userId: string, tronco: string): Promise<{ telefone: string } | null> {
  const { data, error } = await linhas().select("*").eq("user_id", userId);
  if (error) throw new Error("Não foi possível conferir a linha. Tente novamente.");
  const linha = ((data ?? []) as Record<string, unknown>[]).find((l) => tronco && [l.livekit_trunk_id, l.sip_trunk_id].includes(tronco));
  return linha ? { telefone: String(linha.telefone_associado ?? "").trim() } : null;
}

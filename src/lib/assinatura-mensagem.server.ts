import { assinaturaMensagem } from "./assinatura-mensagem";

type Remetente = {
  isPrincipal: boolean;
  authUserId: string;
  memberName?: string | null;
  memberRole?: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any;
};

/** Nome de quem envia pelo painel: conta (dono) ou colaborador com a opção de nome ativa. */
export async function assinaturaDoRemetente(context: Remetente) {
  let nomeConta = "";
  let assinar = true;
  if (context.isPrincipal) {
    const { data: perfil } = await context.supabase.from("profiles").select("full_name, company").eq("id", context.authUserId).maybeSingle();
    nomeConta = perfil?.full_name || perfil?.company || "";
    if (!nomeConta.trim()) {
      // Perfil ainda sem nome: usa o nome informado no cadastro da conta.
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/admin.server");
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data: conta } = await (supabaseAdmin as any).auth.admin.getUserById(context.authUserId);
        const cadastro = conta?.user?.user_metadata?.full_name;
        if (typeof cadastro === "string") nomeConta = cadastro;
      } catch { /* sem nome registrado: a mensagem segue sem nome no topo */ }
    }
  } else {
    // Opção do colaborador; se a coluna ainda não existir, vale o padrão (ativo).
    const { supabaseAdmin } = await import("@/integrations/supabase/admin.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const opcao = await (supabaseAdmin as any).from("equipe_membros").select("assinar_nome").eq("member_user_id", context.authUserId).maybeSingle();
    assinar = opcao.error ? true : (opcao.data as { assinar_nome?: boolean | null } | null)?.assinar_nome !== false;
  }
  return assinaturaMensagem({ principal: context.isPrincipal, nomeConta, membroNome: context.memberName ?? null, membroFuncao: context.memberRole ?? null, assinar });
}

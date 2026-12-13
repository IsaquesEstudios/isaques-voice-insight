import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";
import { normalizarPostagem, type EntradaPostagem, type TipoMidia } from "./instagram-publicacoes";

type Conta = { igId: string };
function validaConta<T extends Conta>(i: T): T {
  if (!i?.igId || !/^\d{3,30}$/.test(String(i.igId))) throw new Error("Conecte o Instagram novamente.");
  return i;
}
const validaId = (i: { id: string }) => {
  if (!/^[0-9a-f-]{36}$/i.test(i?.id ?? "")) throw new Error("Publicação não encontrada.");
  return { id: i.id };
};
const TABELA = "instagram_postagens";
const PASTA = "agendadas";

/** Limite consultado na Meta e publicações da conta; também avança as que estão em andamento. */
export const painelPostagensInstagram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: Conta) => validaConta({ igId: i?.igId }))
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const srv = await import("./instagram-publicacoes.server");
    const userId = String(context.userId);
    const limite = await srv.tokenDaConta(userId, data.igId).then((t) => srv.consultarLimite(data.igId, t)).catch(() => null);
    await srv.processarPostagensInstagram({ userId, igId: data.igId }, 5).catch(() => undefined);
    const { data: linhas, error } = await chatDb.from(TABELA)
      .select("id, tipo, legenda, midias, opcoes, agendado_para, status, erro, aviso, permalink, publicado_em")
      .eq("user_id", userId).eq("ig_id", data.igId).order("agendado_para", { ascending: false }).limit(60);
    if (error) return { limite, postagens: [], ativacaoPendente: srv.tabelaAusente(error), falha: !srv.tabelaAusente(error) };
    const postagens = ((linhas ?? []) as unknown as import("./instagram-publicacoes.server").LinhaPostagem[]).map((p) => ({
      id: p.id, tipo: p.tipo, legenda: p.legenda, itens: p.midias.length, colaboradores: p.opcoes.colaboradores ?? [],
      agendadoPara: p.agendado_para, status: p.status, erro: p.erro, aviso: p.aviso, permalink: p.permalink, publicadoEm: p.publicado_em,
    }));
    return { limite, postagens, ativacaoPendente: false, falha: false };
  });

export const salvarPostagemInstagram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: Conta & EntradaPostagem) => ({ igId: validaConta(i).igId, ...normalizarPostagem(i) }))
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const srv = await import("./instagram-publicacoes.server");
    const userId = String(context.userId);
    await srv.tokenDaConta(userId, data.igId); // confirma que a conta é do dono
    const caminhos = [...data.midias.map((m) => m.caminho), data.opcoes.capa?.caminho].filter(Boolean);
    if (caminhos.some((c) => !c?.startsWith(`${userId}/${PASTA}/`))) throw new Error("Arquivo inválido.");
    const { data: nova, error } = await chatDb.from(TABELA).insert({
      user_id: userId, ig_id: data.igId, tipo: data.tipo, legenda: data.legenda, midias: data.midias, opcoes: data.opcoes,
      agendado_para: data.agendadoPara ?? new Date().toISOString(),
    } as never).select("*").single();
    if (error || !nova) {
      throw new Error(srv.tabelaAusente(error)
        ? "O agendamento de publicações ainda não foi ativado no banco de dados."
        : "Não foi possível salvar a publicação.");
    }
    if (!data.agendadoPara) await srv.avancarPostagem(nova as unknown as import("./instagram-publicacoes.server").LinhaPostagem).catch(() => undefined);
    return { id: String((nova as { id: string }).id), agendada: Boolean(data.agendadoPara) };
  });

/** Cancela um agendamento ou remove do histórico. Não interrompe o que já está sendo enviado à Meta. */
export const excluirPostagemInstagram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(validaId)
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const srv = await import("./instagram-publicacoes.server");
    const { data: removidas } = await chatDb.from(TABELA).delete()
      .eq("id", data.id).eq("user_id", String(context.userId)).in("status", ["agendado", "erro", "publicado"]).select("user_id, midias, opcoes");
    const linha = removidas?.[0] as unknown as Pick<import("./instagram-publicacoes.server").LinhaPostagem, "user_id" | "midias" | "opcoes"> | undefined;
    if (!linha) throw new Error("Esta publicação já está sendo enviada ao Instagram e não pode ser cancelada.");
    await srv.removerArquivos(linha);
    return { ok: true };
  });

export const repetirPostagemInstagram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(validaId)
  .handler(async ({ data, context }) => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const agora = new Date().toISOString();
    const { data: ok } = await chatDb.from(TABELA)
      .update({ status: "agendado", erro: null, aviso: null, etapa: null, tentativas: 0, agendado_para: agora, atualizado_em: agora } as never)
      .eq("id", data.id).eq("user_id", String(context.userId)).eq("status", "erro").select("id");
    if (!ok?.length) throw new Error("Publicação não encontrada.");
    return { ok: true };
  });

/** Endereço temporário para enviar um arquivo que ficará guardado até a publicação. */
export const prepararArquivoPostagem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { nome: string; tipo: TipoMidia }) => {
    const ext = (i?.nome ?? "").split(".").pop()?.toLowerCase() ?? "";
    const ok = i?.tipo === "IMAGE" ? ["jpg", "jpeg"].includes(ext) : i?.tipo === "VIDEO" && ["mp4", "mov"].includes(ext);
    if (!ok) throw new Error(i?.tipo === "IMAGE" ? "Envie fotos em JPEG." : "Envie vídeos em MP4 ou MOV.");
    return { ext };
  })
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const { BUCKET_MIDIA } = await import("./instagram-publicacoes.server");
    const userId = String(context.userId);
    const pasta = `${userId}/${PASTA}`;
    // Sobras: arquivos com mais de um dia que nenhuma publicação pendente usa.
    const { data: arquivos } = await supabaseAdmin.storage.from(BUCKET_MIDIA).list(pasta, { limit: 200 });
    const corte = Date.now() - 24 * 3600 * 1000;
    const velhos = (arquivos ?? []).filter((f) => f.created_at && Date.parse(f.created_at) < corte).map((f) => `${pasta}/${f.name}`);
    if (velhos.length) {
      const { data: pendentes, error } = await chatDb.from(TABELA).select("midias, opcoes").eq("user_id", userId).neq("status", "publicado");
      if (!error) {
        const emUso = JSON.stringify(pendentes ?? []);
        const sobras = velhos.filter((c) => !emUso.includes(c));
        if (sobras.length) await supabaseAdmin.storage.from(BUCKET_MIDIA).remove(sobras);
      }
    }
    const caminho = `${pasta}/${crypto.randomUUID()}.${data.ext}`;
    const { data: s, error } = await supabaseAdmin.storage.from(BUCKET_MIDIA).createSignedUploadUrl(caminho);
    if (error || !s) throw new Error("Não foi possível iniciar o envio do arquivo.");
    return { caminho, token: s.token };
  });

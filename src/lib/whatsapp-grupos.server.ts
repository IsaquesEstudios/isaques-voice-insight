import { conviteNaJanela, explicarErroGrupo, linkConviteValido } from "./whatsapp-grupos";

export async function enviarConvites(userId: string, data: { phoneNumberId: string; grupoId: string; pessoas: string[] }) {
  const { tokenDoNumero } = await import("./whatsapp-disparos.server");
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  const { token } = await tokenDoNumero(userId, data.phoneNumberId);
  const graph = "https://graph.facebook.com/v26.0";
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const resposta = await fetch(`${graph}/${encodeURIComponent(data.grupoId)}/invite_link`, { headers, signal: AbortSignal.timeout(15_000) });
  const bruto = await resposta.json() as { invite_link?: string; error?: { code?: number; message?: string } };
  if (!resposta.ok || bruto.error) throw new Error(explicarErroGrupo(bruto.error, resposta.status));
  if (!linkConviteValido(bruto.invite_link)) throw new Error("O convite ainda não está disponível. Tente obter o convite novamente, sem recriar o grupo.");
  const link = bruto.invite_link;
  const resultados: { telefone: string; enviado: boolean; erro: string | null }[] = [];
  for (const telefone of data.pessoas) {
    try {
      const conversa = await chatDb.from("whatsapp_conversas").select("id")
        .eq("user_id", userId).eq("phone_number_id", data.phoneNumberId).eq("contato_wa_id", telefone).maybeSingle();
      if (conversa.error) throw new Error("Não foi possível conferir a conversa deste número.");
      const entrada = conversa.data ? await chatDb.from("whatsapp_mensagens").select("criado_em")
        .eq("user_id", userId).eq("conversa_id", conversa.data.id).eq("direcao", "entrada")
        .order("criado_em", { ascending: false }).limit(1).maybeSingle() : null;
      if (entrada?.error) throw new Error("Não foi possível conferir a janela de envio.");
      if (!conviteNaJanela(entrada?.data?.criado_em ?? null)) {
        throw new Error("Sem mensagem recebida nas últimas 24h. Copie o link e use um template aprovado ou aguarde a pessoa escrever.");
      }
      const texto = `Você foi convidado para um grupo no WhatsApp. Para entrar, abra o convite: ${link}`;
      const envio = await fetch(`${graph}/${data.phoneNumberId}/messages`, {
        method: "POST", headers, signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({ messaging_product: "whatsapp", to: telefone, type: "text", text: { body: texto } }),
      });
      const retorno = await envio.json() as { messages?: { id: string }[]; error?: { code?: number; message?: string } };
      if (!envio.ok || retorno.error) {
        throw new Error(retorno.error?.code === 131047 ? "A janela de 24h expirou. Use um template aprovado para enviar o convite." : "A Meta recusou o convite. Copie o link para enviar por uma conversa autorizada.");
      }
      const id = retorno.messages?.[0]?.id;
      if (!id) throw new Error("A Meta não confirmou o envio. Confira a conversa antes de tentar novamente.");
      const salvo = await chatDb.from("whatsapp_mensagens").insert({
        conversa_id: conversa.data!.id, user_id: userId, wa_message_id: id,
        direcao: "saida", tipo: "text", texto, status: "enviada", criado_em: new Date().toISOString(),
      });
      if (salvo.error) {
        resultados.push({ telefone, enviado: true, erro: "Convite enviado, mas não foi possível salvar a mensagem no painel. Não reenvie." });
      } else resultados.push({ telefone, enviado: true, erro: null });
    } catch (e) {
      resultados.push({ telefone, enviado: false, erro: e instanceof Error ? e.message : "Não foi possível enviar o convite. Confira a conversa antes de tentar novamente." });
    }
  }
  return { link, resultados };
}
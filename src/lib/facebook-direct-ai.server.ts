import { chatDb } from "@/integrations/supabase/chat-db.server";
import { automacaoLiberada } from "@/lib/acesso.server";
import { decryptApiKey, generateGeminiReply } from "@/lib/whatsapp-ai.server";
import { carregarTemperatura } from "./assistente-config.server";
import { conversaAtual } from "./historico-ia";
import { lerMarcadores, pediuHumano } from "@/lib/marcadores-ia";
import { decidirReuniao, expedienteTexto } from "@/lib/agenda-ia";
import { carregarReuniao, horariosLivresAgenda, lerProposta, registrarReuniao, respostaResultado, reunioesMarcadasDoCliente, salvarProposta } from "@/lib/agenda-ia.server";
import { graphDirect, ErroMetaDirect } from "./facebook-direct.server";
import type { FalhaDirect } from "./instagram-direct-erros";

import { notificarTransferenciaDirect } from "./notificacoes-atendimento.server";
import { historicoAposCorte } from "./instagram-direct-exclusao";
import { pausaDirectAtiva } from "./instagram-direct-regras";
import { comNomeNoTopoDirect } from "./assinatura-mensagem";
import { chaveReservaOpenAi } from "./openai-reserva.server";

import { descreverEventoDirect, descreverMensagemGraph, entradaAutomatizavel, 
  type EventoDirect, type MensagemGraphDirect } from "./instagram-eventos";

export { entradaAutomatizavel, type EventoDirect };

export async function processarEventosDirect(entries: { id: string; messaging?: EventoDirect[] }[]) {
  for (const entry of entries) {
    const conn = await chatDb.from("facebook_conexoes").select("user_id, fb_id, page_id, token_ciphertext, ia_automatica, ia_agent_id")
      .eq("page_id", entry.id).limit(100);
    for (const conta of conn.data ?? []) {
      const userId = String(conta.user_id), fbId = String(conta.fb_id);
      for (const evento of entry.messaging ?? []) {
        if (!evento.sender || !evento.recipient) continue;
        if (evento.message?.is_echo) {
          if (String(evento.message.app_id ?? "") === process.env["META_APP_ID"]) continue;
          const enviada = await chatDb.from("facebook_direct_ai_runs").select("reply_id").eq("user_id", userId).eq("fb_id", fbId)
            .eq("reply_id", evento.message.mid).limit(1);
          if (enviada.data?.length) continue;
          await chatDb.from("facebook_direct_controles").upsert({ user_id: userId, fb_id: fbId, psid: evento.recipient.id,
            manual: true, updated_at: new Date().toISOString() }, { onConflict: "user_id,fb_id,psid" });
          // Um atendente respondeu pelo Facebook: a transferência deixa de estar pendente no painel.
          await chatDb.from("facebook_direct_ai_runs").update({ status: "sent" }).eq("user_id", userId).eq("fb_id", fbId)
            .eq("psid", evento.recipient.id).eq("status", "transferred");
          continue;
        }
        if (![fbId, String(conta.page_id), entry.id].includes(evento.recipient.id) || !conta.ia_automatica || !conta.ia_agent_id || !entradaAutomatizavel(evento)) continue;
        const entrada = descreverEventoDirect(evento);
        if (!entrada) continue;
        // Conta sem assinatura nem cortesia: a IA não responde.
        if (!(await automacaoLiberada(userId))) continue;
        const psid = evento.sender.id;
        const controle = await chatDb.from("facebook_direct_controles").select("manual, updated_at").eq("user_id", userId).eq("fb_id", fbId).eq("psid", psid).maybeSingle();
        if (controle.error || pausaDirectAtiva(controle.data?.manual, controle.data?.updated_at ? String(controle.data.updated_at) : null)) continue;
        // Pausa vencida (24h sem ação da equipe): a IA reassume a conversa.
        if (controle.data?.manual) await chatDb.from("facebook_direct_controles").update({ manual: false, updated_at: new Date().toISOString() })
          .eq("user_id", userId).eq("fb_id", fbId).eq("psid", psid);
        const claim = await chatDb.from("facebook_direct_ai_runs").insert({ user_id: userId, fb_id: fbId, psid, message_id: entrada.mid });
        if (claim.error) continue; // A chave composta impede respostas duplicadas em reenvios da Meta.
        const finalizar = async (status: string, replyId?: string) => {
          await chatDb.from("facebook_direct_ai_runs").update({ status, ...(replyId ? { reply_id: replyId } : {}) })
            .eq("user_id", userId).eq("fb_id", fbId).eq("message_id", entrada.mid);
        };
        let etapa: FalhaDirect = "failed_config";
        try {
          const [agente, chave] = await Promise.all([
            chatDb.from("whatsapp_ai_agents").select("name, area, mission, tone, emoji_usage, response_length, language, restrictions, knowledge, assuntos, quando_redirecionar")
              .eq("user_id", userId).eq("id", conta.ia_agent_id).maybeSingle(),
            chatDb.from("whatsapp_ai_credentials").select("gemini_api_key_ciphertext").eq("user_id", userId).maybeSingle(),
          ]);
          if (agente.error || chave.error || !agente.data || !chave.data) { await finalizar("failed_config"); continue; }
          const token = await decryptApiKey(String(conta.token_ciphertext));
          type Mensagem = MensagemGraphDirect & { id: string; from?: { id: string }; created_time: string };
          etapa = "failed_history";
          const buscar = (campos: string) => graphDirect<{ data: { id: string; participants?: { data: { id: string }[] }; messages?: { data: Mensagem[] } }[] }>(
            `/${conta.page_id}/conversations?platform=messenger&fields=participants{id},messages.limit(20){${campos}}&limit=100`, token);
          // Campos de mídia/story são opcionais: se a Meta recusar, segue só com o texto.
          const conversas = await buscar("id,message,created_time,from{id,name},attachments,shares").catch(() => buscar("id,message,created_time,from{id,name}"));
          const conversa = conversas.data.find((c) => c.participants?.data.some((p) => p.id === psid) || c.messages?.data.some((m) => m.from?.id === psid));
          if (!conversa) { await finalizar("failed_history"); continue; }
          // Conversa excluída no painel: a IA ignora tudo o que veio antes do horário de corte.
          const corte = await chatDb.from("facebook_direct_controles").select("historico_desde").eq("user_id", userId).eq("fb_id", fbId).eq("psid", psid).maybeSingle();
          const historico = historicoAposCorte((conversa.messages?.data ?? []).slice().reverse(), corte.data?.historico_desde ? String(corte.data.historico_desde) : null);
          if (!historico.some((m) => m.id === entrada.mid)) historico.push({ id: entrada.mid, message: entrada.texto, from: { id: psid }, created_time: new Date(evento.timestamp ?? Date.now()).toISOString() });
          const agentId = String(conta.ia_agent_id);
          const cfgReuniao = await carregarReuniao(userId, agentId);
          const chaveCtrl = { user_id: userId, fb_id: fbId, psid };
          const propostaReuniao = cfgReuniao.ativo ? await lerProposta("facebook_direct_controles", chaveCtrl) : null;
          const livresReuniao = cfgReuniao.ativo ? await horariosLivresAgenda(userId, cfgReuniao).catch(() => []) : [];
          const marcadasCliente = cfgReuniao.ativo ? await reunioesMarcadasDoCliente({ userId, canal: "Facebook", contatoId: psid,
            textosCliente: historico.filter((m) => m.from?.id === psid).map((m) => m.message ?? "") }).catch(() => []) : [];
          const atendimento = conversaAtual(historico.map((m) => ({ direcao: m.from?.id === psid ? "entrada" : "saida", texto: (m.id === entrada.mid ? entrada.texto : descreverMensagemGraph(m)) || null, criado_em: m.created_time })));
          etapa = "failed_ai";
          const raw = await generateGeminiReply({ ...(cfgReuniao.ativo ? { agenda: { livres: livresReuniao, proposta: propostaReuniao?.inicio ?? null, reunioes: marcadasCliente, expediente: expedienteTexto(cfgReuniao) } } : {}), apiKey: await decryptApiKey(String(chave.data.gemini_api_key_ciphertext)), reservaApiKey: await chaveReservaOpenAi(chatDb, userId),
            agent: { ...agente.data, temperatura: await carregarTemperatura(chatDb, userId, agentId) } as Parameters<typeof generateGeminiReply>[0]["agent"],
            history: atendimento.slice(-20).map(({ direcao, texto }) => ({ direcao, texto })), jaCumprimentou: atendimento.some((m) => m.direcao === "saida") });
          const marc = lerMarcadores(raw);
          const transferir = Boolean(marc.redirecionar || pediuHumano(entrada.texto));
          // Revalida depois da geração: o atendente pode ter assumido ou desligado a IA neste intervalo.
          const [atual, ctrl, recentes] = await Promise.all([
            chatDb.from("facebook_conexoes").select("ia_automatica, ia_agent_id").eq("user_id", userId).eq("fb_id", fbId).maybeSingle(),
            chatDb.from("facebook_direct_controles").select("manual, updated_at").eq("user_id", userId).eq("fb_id", fbId).eq("psid", psid).maybeSingle(),
            graphDirect<{ messages?: { data: Mensagem[] } }>(`/${conversa.id}?fields=messages.limit(1){id,from{id},created_time}`, token),
          ]);
          const ultima = recentes.messages?.data[0];
          if (atual.error || ctrl.error || !atual.data?.ia_automatica || atual.data.ia_agent_id !== conta.ia_agent_id || pausaDirectAtiva(ctrl.data?.manual, ctrl.data?.updated_at ? String(ctrl.data.updated_at) : null) || (ultima && ultima.id !== entrada.mid && Date.parse(ultima.created_time) > (evento.timestamp ?? 0))) {
            await finalizar("skipped"); continue;
          }
          let resposta = transferir ? "Vou te transferir para um atendente, só um momento." : marc.limpo;
          if (cfgReuniao.ativo && !transferir) {
            const decisao = decidirReuniao({ texto: raw, cfg: cfgReuniao, livres: livresReuniao, proposta: propostaReuniao, agora: new Date() });
            let texto = decisao.resposta;
            if (decisao.acao === "propor") await salvarProposta("facebook_direct_controles", chaveCtrl, "user_id,fb_id,psid", decisao.inicio);
            else if (decisao.acao === "agendar") {
              const resultado = await registrarReuniao({ userId, cfg: cfgReuniao, inicio: decisao.inicio, contatoNome: null, contato: `Facebook (ID ${psid})`, canal: "Facebook", agenteNome: agente.data.name ?? null, contatoId: psid, dados: decisao.dados });
              texto = respostaResultado(resultado, texto, decisao.inicio, livresReuniao, cfgReuniao.linkPadrao);
              await salvarProposta("facebook_direct_controles", chaveCtrl, "user_id,fb_id,psid", null);
            } else if (decisao.proposta === "limpar" && propostaReuniao) await salvarProposta("facebook_direct_controles", chaveCtrl, "user_id,fb_id,psid", null);
            resposta = lerMarcadores(texto).limpo || resposta;
          }
          if (!resposta) { await finalizar("skipped"); continue; }
          if (resposta.length > 1000) { await finalizar("failed_length"); continue; }
          // Nome do assistente no topo, quando a opção está ativa; coluna ausente ou erro seguem sem nome.
          const assinar = await chatDb.from("whatsapp_ai_agents").select("name, assinar_nome").eq("user_id", userId).eq("id", conta.ia_agent_id).maybeSingle();
          if (!assinar.error && assinar.data?.assinar_nome) resposta = comNomeNoTopoDirect(String(assinar.data.name ?? agente.data.name ?? ""), resposta);
          if (!entradaAutomatizavel(evento)) { await finalizar("skipped"); continue; }
          etapa = "failed_meta";
          const enviado = await graphDirect<{ message_id: string }>(`/${conta.page_id}/messages`, token, {
            recipient: { id: psid }, messaging_type: "RESPONSE", message: { text: resposta },
          });
          await finalizar(transferir ? "transferred" : marc.concluido ? "concluded" : "sent", enviado.message_id);
          if (transferir) await chatDb.from("facebook_direct_controles").upsert({ user_id: userId, fb_id: fbId, psid,
            manual: true, updated_at: new Date().toISOString() }, { onConflict: "user_id,fb_id,psid" });
          if (transferir) await notificarTransferenciaDirect(chatDb, { canal: "Messenger", userId, contaId: fbId, contatoId: psid, mensagemId: entrada.mid, agentId,
            apiKey: await decryptApiKey(String(chave.data.gemini_api_key_ciphertext)).catch(() => ""),
            historico: atendimento.slice(-20).map(({ direcao, texto }) => ({ direcao, texto })),
            motivo: marc.redirecionar ?? "O cliente pediu para falar com uma pessoa" });
        } catch (erro) { const status = erro instanceof ErroMetaDirect ? erro.status : etapa; await finalizar(status); console.error("facebook direct: falha na resposta automática", { status }); }
      }
    }
  }
}
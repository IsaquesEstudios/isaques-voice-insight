# Coexistência: WhatsApp no celular + painel Omniasyn

## O que muda para você
- O botão "Conectar WhatsApp" passa a abrir a janela da Meta no modo de coexistência: o cliente conecta o número que já usa no aplicativo WhatsApp Business do celular, sem perder o app.
- Mensagens que o lojista enviar pelo celular aparecem no painel como mensagens enviadas (balão de saída), na conversa certa, sem disparar a IA nem som de notificação.
- Ao chegar uma mensagem enviada pelo celular, a IA daquela conversa é pausada automaticamente (o humano assumiu), igual ao "Assumir".
- Histórico antigo (evento history): mensagens recebidas pela sincronização são gravadas nas conversas, sem acionar IA, som ou contadores.

## Etapas
1. Página Números de WhatsApp: incluir o modo de coexistência na janela da Meta (featureType `whatsapp_business_app_onboarding`, sessionInfoVersion 3) e aceitar o evento de conclusão específico desse modo (FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING) para capturar a conta e o número.
2. Webhook: tratar o campo `smb_message_echoes` (mensagens enviadas pelo celular) gravando como saída, atualizando a conversa e pausando a IA.
3. Webhook: tratar o campo `history` gravando as mensagens antigas com a data original, ignorando duplicadas.
4. Teste com um número de homologação antes de clientes reais.

## Detalhes técnicos
- `src/routes/_authenticated/whatsapp-numeros.tsx`: `extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" }`; listener aceita o novo evento.
- `src/routes/api/public/webhooks/whatsapp.ts`: ler `change.field`; para `smb_message_echoes` usar `value.message_echoes[]` (`to` = contato) e inserir em `whatsapp_mensagens` com `direcao: "saida"`, upsert da conversa por `phone_number_id,contato_wa_id`, desativar IA da conversa no controle existente; para `history` percorrer `value.history[].threads[].messages[]`, direção pela comparação `from` vs número do negócio, deduplicação por `wa_message_id`. Tudo no banco externo, sem novas tabelas.
- Sem mudanças em outras páginas.

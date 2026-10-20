# Revisão completa do WhatsApp (API oficial + coexistência)

## O problema principal: "recebe, mas não envia (permissão negada)"
Receber e enviar usam autorizações diferentes na Meta:
- **Receber** só precisa que o app esteja inscrito na conta comercial (isso está funcionando).
- **Enviar** precisa que a autorização salva tenha a permissão de envio de mensagens **para aquela conta comercial específica**.

Pontos do código atual que podem causar o erro (código 10 / 200):
1. Ao conectar, quando a Meta não informa qual conta comercial foi escolhida, o painel pega a **primeira** da lista de permissões. Se a pessoa tem mais de uma conta, a autorização pode ficar salva na conta errada.
2. O painel **não confere** se a autorização recebida inclui a permissão de envio antes de dizer "conectado".
3. Se o mesmo número aparece em contas comerciais diferentes, o envio pode usar a autorização de outra conta.
4. Causas fora do código (o painel passará a mostrar claramente): conta comercial restrita/bloqueada ou sem pagamento, app da Meta sem acesso avançado à permissão de envio, empresa não verificada.

## O que vou fazer
1. **Diagnóstico por número** na tela de Números (botão "Verificar envio"): consulta a Meta e mostra, em português, se a autorização tem permissão de envio para aquela conta, se a conta está restrita/sem pagamento, o tipo do número (coexistência ou API) e o motivo exato quando algo falta.
2. **Conexão mais segura**: usar sempre a conta comercial informada pela janela da Meta; se não vier, escolher a conta que de fato contém o número escolhido; recusar a conexão (com mensagem clara pedindo reconectar marcando a permissão) quando faltar a permissão de envio.
3. **Envio sempre com a autorização certa**: buscar a autorização pela conta comercial do número, e se a Meta recusar por permissão, tentar outra autorização válida da mesma conta antes de falhar.
4. **Erros traduzidos em todos os envios** (conversa, disparos, lembretes, IA): mostrar o motivo real da Meta com o código, e não um texto genérico.
5. **Revisão da coexistência** conforme a documentação oficial atual: janela de conexão, mensagens enviadas pelo celular, histórico e contatos (pedido de sincronização nas primeiras 24h), não registrar números de coexistência, e conferir inscrição do app após conectar.
6. **Relatório final** listando tudo que foi revisado, o que foi corrigido e o que depende de ação sua na Meta.

## Detalhes técnicos
- `src/lib/whatsapp.functions.ts`: na troca do código, validar `debug_token` (`granular_scopes` de `whatsapp_business_messaging` e `whatsapp_business_management` contendo o WABA); seleção de WABA pelo número escolhido; nova função de diagnóstico (debug_token + `GET /{waba}?fields=account_review_status,business_verification_status` + `GET /{phone}?fields=platform_type,status,quality_rating,is_on_biz_app`); helper único de token por `waba_id` com fallback para outras contas do mesmo dono.
- `src/routes/_authenticated/whatsapp-numeros.tsx`: botão e diálogo de diagnóstico; manter evento `FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING`.
- `src/routes/api/public/webhooks/whatsapp.ts` e `src/lib/whatsapp-disparos.server.ts`: usar o helper de token e `src/lib/whatsapp-erros.ts` para traduzir falhas.
- Pedido de sincronização `smb_app_data` (contatos + histórico) logo após conectar número de coexistência.
- Sem novas tabelas; tudo no banco externo.

# Cada conta vê só os próprios dados

## Causa
O painel guarda uma cópia dos dados no navegador para as telas abrirem mais rápido. Essa cópia não fica marcada com a conta a que pertence. Quando você cria ou entra em outra conta no mesmo navegador, a tela mostra primeiro a cópia da conta anterior. Os dados no banco já são separados por conta. O problema está só nessa cópia guardada no navegador.

## O que muda
- A cópia salva no navegador passa a ficar marcada com a conta que fez login.
- Ao entrar, criar conta ou sair, se a conta for diferente da que está marcada, a cópia antiga é apagada antes de qualquer tela aparecer.
- Ao sair, a cópia é apagada sempre.
- Resultado: uma conta nova abre vazia e nunca mostra dados de outra conta.

## Detalhes técnicos
- `src/components/query-persist.tsx`: salvar o id do usuário junto com o cache (chave `voice-panel-query-cache-owner`). Ao iniciar, se o usuário da sessão for diferente do dono salvo, executar `queryClient.clear()` e remover a chave do localStorage antes de restaurar.
- `src/routes/__root.tsx` (`onAuthStateChange`): em `SIGNED_IN`, comparar `session.user.id` com o dono salvo e, se diferente, limpar o cache; em `SIGNED_OUT`, executar `queryClient.clear()` e remover o cache persistido.
- Subir o `buster` para `v3` para descartar caches antigos que já estão salvos.
- Nenhuma mudança no banco nem nas regras de acesso.

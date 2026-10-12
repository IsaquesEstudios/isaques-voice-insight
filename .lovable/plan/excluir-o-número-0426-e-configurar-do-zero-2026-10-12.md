# Excluir o número 0426 e configurar do zero

## Ideia
Sem botão "Recomeçar". Excluir o número já apaga tudo, e depois você adiciona o número de novo. O painel conduz cada passo até o número ficar conectado.

## 1. Exclusão completa
Ao excluir, o painel:
- Desconecta o número da Meta, quando ela permitir.
- Apaga do sistema as conversas, mensagens, etiquetas, fluxos, campanhas, lembretes, ajustes da IA e o nome do número.
- Se for o último número da conta, também desvincula a conta do WhatsApp.
- Se a Meta recusar a desconexão porque o número nunca ficou ativo (caso do 0426), a exclusão continua mesmo assim e mostra um aviso em português.

## 2. Passo a passo depois de adicionar o número de novo
1. **Vincular**: o número aparece no painel.
2. **Receber código**: você escolhe SMS ou ligação e digita o código recebido.
3. **Criar PIN e conectar**: você escolhe um PIN de 6 dígitos. O painel registra o número uma única vez e grava esse PIN. Isso resolve o erro "a conta não existe na API de Nuvem".
4. **Conectado**: o painel confere o status real na Meta e libera a escolha do assistente.

## 3. Proteções
- Pausa da Meta (erro 133016): o botão fica bloqueado e mostra em português quanto tempo falta. O painel não tenta conectar sozinho durante a pausa.
- PIN incorreto ou conta inexistente: mensagem clara com o próximo passo dentro do painel.

## Detalhes técnicos
- `src/lib/whatsapp.functions.ts`: exclusão tolerante à recusa da Meta (seguir a limpeza e retornar aviso); ações `request_code`, `verify_code` e `register` com PIN; tradução dos erros 133016, 133005 e "account does not exist".
- `src/routes/_authenticated/whatsapp-numeros.tsx`: passos 2 e 3 no card do número pendente, bloqueio durante a pausa e aviso após a exclusão.
- Nenhuma mudança no banco.

# Recomeçar a conexão do número final 0426

## O que a Meta está dizendo
A mensagem "A conta não existe na API de Nuvem" confirma o que vimos: o número nunca terminou o registro. Por isso a Meta não aceita criar o PIN pelo Gerenciador dela. A ordem certa é: registrar o número já com um PIN novo. Depois disso ele fica ativo.

O botão **"Criar PIN e finalizar"** do painel faz exatamente isso: registra o número e grava o PIN escolhido no mesmo passo. Não precisa criar o PIN na Meta antes.

## Plano
1. **Botão "Recomeçar configuração"** no card do número, quando ele estiver offline:
   - Volta o passo a passo ao início: pede um novo código por SMS ou ligação, você digita o código e depois escolhe um PIN de 6 dígitos.
   - Depois do PIN, o painel faz um único registro e confere o status real na Meta.
2. **Proteção contra a pausa da Meta (erro 133016)**:
   - Se a Meta estiver pausando, o botão fica bloqueado e mostra em português quanto tempo esperar, em vez do erro em inglês.
   - O painel não tenta registrar sozinho enquanto a pausa estiver ativa.
3. **Mensagens claras** para "conta não existe na API de Nuvem" e "PIN incorreto", sempre dizendo o próximo passo dentro do painel.

## O que fazer agora, mesmo antes da mudança
Espere pelo menos 1 hora sem clicar. Depois clique **uma única vez** em "Criar PIN e finalizar", escolha um PIN novo e anote.

## Detalhes técnicos
- `src/lib/whatsapp.functions.ts`: ação de recomeço (`request_code` → `verify_code` → `register` com PIN), mais tradução dos erros 133016, 133005 e "account does not exist".
- `src/routes/_authenticated/whatsapp-numeros.tsx`: botão e diálogo de recomeço no card offline; bloqueio do botão durante a pausa.
- Nenhuma mudança no banco.

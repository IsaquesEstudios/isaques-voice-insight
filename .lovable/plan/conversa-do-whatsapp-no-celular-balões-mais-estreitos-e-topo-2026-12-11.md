# Conversa do WhatsApp no celular: balões mais estreitos e topo em duas linhas

## O que muda

1. Balões das mensagens
   - No celular, cada balão passa a ocupar no máximo 85% da largura da conversa (hoje ocupa 100%).
   - Mensagens recebidas ficam encostadas à esquerda, com 15% livres à direita; mensagens enviadas ficam encostadas à direita, com 15% livres à esquerda.
   - Em telas maiores (tablet e computador) nada muda.

2. Topo da conversa em duas linhas (somente no celular)
   - Linha 1: seta de voltar, foto, nome e telefone do contato (com mais espaço, sem cortar o nome) e o menu de três pontos à direita.
   - Linha 2: botões "Finalizar" e "Desligar IA / Ligar IA", lado a lado, dividindo a largura.
   - No computador o topo continua em uma única linha, como está hoje.

```text
Celular
+------------------------------------------+
| <-  (foto)  Nome do contato           ⋮  |
|             +55 11 ...                   |
| [ Finalizar ]        [ Desligar IA ]     |
+------------------------------------------+
```

## Detalhes técnicos

- Arquivo único: `src/routes/_authenticated/whatsapp.tsx`.
- Balão (linha ~1456): trocar `max-w-full` por `max-w-[85%]`, mantendo os limites `@min-[640px]:max-w-[40%]` e `@min-[1024px]:max-w-[30%]`. O valor de 85% é um pedido explícito do usuário e não tem token equivalente no design system (exceção declarada).
- Cabeçalho (linhas ~1406-1432): separar `acoesAtendimento` em dois blocos — botões de atendimento (Finalizar + IA) e menu de opções (três pontos). O contêiner do topo vira `flex-wrap` no celular; a linha dos botões recebe `order-last w-full` com botões `flex-1`, e volta a `md:order-none md:w-auto` no computador. O menu de três pontos fica na primeira linha.
- Nenhuma alteração em regras de atendimento, IA ou dados; Instagram e Facebook não são alterados.

## Conferência

- Verificar em 393 px que a compilação passa e, se for possível abrir a conversa logada, que o topo tem duas linhas e os balões param em 85%; conferir que o computador ficou igual.

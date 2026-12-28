# Voz no agente de IA e redirecionamento na mesma ligação

Aprovado em 28/12/2026.

**Por quê:** a voz e o prompt são do agente; em cada ligação só muda a missão. E a campanha precisa saber quando o atendente está ocupado.

## O que muda
- **Agente de IA:** etapa "Voz" com voz, velocidade, jeito de falar e botão de ouvir com esses ajustes (chave do Gemini da conta).
- **Vozes:** as 30 do Gemini, todas a R$ 0,30 por minuto de ligação recebida. Voz antiga salva vira a padrão.
- **Ligação individual:** agente (prompt só para leitura), missão, primeira mensagem e um número de redirecionamento.
- **Campanha:** os mesmos campos, até 5 números, "redirecionar quando" e mensagem final opcionais.
- **Enquanto alguém atende:** `pausar` segura a lista até a conversa acabar; `proximo` só segura quando todos os números estão ocupados. Com um número só, dá no mesmo.
- **Ninguém atendeu:** tenta o próximo número livre; sem nenhum, a IA volta e anota o recado.

## Abordagens
1. **Atendente entra na mesma sala (escolhida):** o painel sabe quem está ocupado e quando acabou. Custa a segunda ligação e mais minutos do LiveKit.
2. Entregar a ligação à operadora e pausar por tempo fixo: mais barato, mas a lista volta com o atendente ainda falando.

## Como
- A sala leva `redirecionamentos` (lista) e `tronco`. O atendente disca com identidade `atendente-<número>`, 20 s por número, para cair antes da caixa postal.
- Ocupado = `atendente-<número>` presente em qualquer sala do LiveKit; vale entre campanhas e ligações.
- O painel registra essa chamada em `voz_chamadas` com origem `redirecionamento`, no preço comum e com a campanha da ligação original. Sem saldo, só ela cai.
- `voz_campanha_tomar` decide se a lista espera, dentro da mesma trava. Contato já redirecionado não ocupa vaga.
- A IA sai da conversa quando o atendente entra. Quando um dos dois desliga, a ligação termina e o resumo é gravado.
- Banco: coluna `voz` em `whatsapp_ai_agents` e a nova `voz_campanha_tomar`. Só acrescenta.
- `numero_transferencia_padrao` continua sendo enviado, para o atendente anterior seguir funcionando.

## Fora
Recepcionista (ligação recebida) continua transferindo pela operadora. Detectar caixa postal do atendente. Prompt acima de 20 mil letras: a tela avisa.

## Plano
1. Lista de vozes, preço, estilo e geração da amostra (`vozes-atendente`, `amostra-voz.server`).
2. Coluna `voz` no agente: salvar, listar, etapa na tela.
3. Redirecionamento no atendente (`redirecionar.py`).
4. Configuração da sala, cobrança e `voz_campanha_tomar`.
5. Telas de ligação e campanha.
6. Suíte completa, conferência visual e troca do atendente local.

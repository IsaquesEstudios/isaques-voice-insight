# Um agente de IA para tudo

**Por quê:** a recepcionista tinha prompt e voz próprios, e as ligações ignoravam o idioma do agente. A pessoa quer uma IA só, igual em WhatsApp, ligação, campanha e recepção.

**Fica no agente:** nome, prompt, idioma, voz, velocidade e jeito. **Fica em cada tela:** a primeira mensagem, a missão, os números.

- Recepcionista: escolhe o agente; saem "Instruções da IA" e "Voz". Linha antiga segue com o texto salvo até alguém escolher um agente.
- Mudou o agente, muda em tudo: ao salvar, a regra de entrada das linhas que o usam é refeita (só se algo mudou); a campanha lê o agente a cada ligação e, se ele sumiu, usa a cópia guardada.
- Agente que atende um número não pode ser excluído antes de trocar a recepcionista.
- Idioma vale na voz, na escuta, nas instruções, na amostra e nas frases prontas. O resumo continua em português.
- Limite do prompt: 45 mil letras e 48 KB (o LiveKit aceita 64 KB no total). Acima disso, a tela avisa.

**Abordagens:** (1) recepcionista guarda o agente e o painel atualiza a regra ao salvar: escolhida, sem consulta durante a ligação. (2) O atendente busca o agente no painel a cada ligação: sempre atual, mas atrasa e cai junto com o painel. (3) Copiar o prompt para a tela da recepcionista: é o problema de hoje.

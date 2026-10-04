# Acabar com os travamentos ao trocar de página e de conversa

## O que causa as travadas hoje
- **Toda troca de página do WhatsApp mostra uma tela de carregamento.** A conferência da assinatura é refeita do zero a cada página. Enquanto ela não termina, a tela inteira some e aparece um ícone girando.
- **Qualquer mensagem nova recarrega tudo.** Quando chega ou muda uma mensagem em qualquer conversa, o painel busca de novo todas as conversas e todas as mensagens abertas. Isso inclui as páginas antigas que você já carregou ao rolar.
- **Buscas repetidas.** Além do tempo real, a lista e a conversa aberta são recarregadas a cada 15 segundos.
- **Trocar de conversa recria a lista inteira de mensagens**, e o painel espera essa busca terminar sem mostrar nada antes.
- **Os vínculos de etiquetas** são recalculados a cada atualização.

## O que vou mudar
1. **Assinatura sem tela de carregamento:** a última resposta conhecida fica guardada e as páginas abrem na hora. A conferência continua sendo feita em segundo plano, e o bloqueio só aparece se ela disser que a assinatura não está ativa. A atualização depois do pagamento continua funcionando.
2. **Tempo real cirúrgico:** a mensagem nova entra direto na conversa certa e a conversa sobe na lista. Nada é recarregado do zero. Atualizações seguidas são agrupadas em uma só.
3. **Menos buscas:** sem a recarga a cada 15 segundos enquanto o tempo real estiver conectado. Ela volta, mais espaçada, só como reserva se a conexão cair.
4. **Troca de conversa instantânea:**
   - As últimas mensagens já aparecem se você abriu aquela conversa antes.
   - Passar o mouse sobre uma conversa já começa a carregá-la.
   - Ao sair de uma conversa, só a primeira página dela fica guardada.
5. **Lista mais leve:** os itens da lista de conversas e os balões só são redesenhados quando o conteúdo deles muda. Fotos e áudios só carregam quando aparecem na tela.
6. **Troca de páginas:** as páginas do menu começam a carregar quando você passa o mouse sobre elas, então abrem mais rápido.

## Detalhes técnicos
- `assinatura-gate.tsx`: remover staleTime 0 e refetchOnMount "always". Usar staleTime de 60s com placeholderData do cache e persistir o último status em localStorage, lido via useEffect. Mostrar o loader só quando não houver nenhum dado. A tela de retorno do checkout continua invalidando `minha-assinatura`.
- `whatsapp.tsx`, tempo real: usar o payload do postgres_changes com `setQueryData`. O INSERT/UPDATE de mensagem atualiza apenas `["whatsapp-mensagens", conversa_id]` (página 0) e move ou atualiza o item em `whatsapp-conversas`. Usar uma invalidação com debounce de 1,5s como fallback, com `refetchType: "active"` e o fetch limitado à primeira página (`refetchPage`/trim de pages).
- `refetchInterval`: false quando o canal estiver em SUBSCRIBED; 60s caso contrário.
- Trocar o `key` do Virtuoso para remontar só na troca de conversa. Adicionar `placeholderData` e `prefetchInfiniteQuery` no onMouseEnter do item. Aplicar `maxPages`/trim ao desmontar.
- `React.memo` em ItemConversa e BalaoMensagem, com callbacks estáveis (useCallback). `computeItemKey` no Virtuoso. Usar `useDeferredValue` na busca. Pré-calcular os vínculos de etiquetas em Map.
- Router: `defaultPreload: "intent"`, e `preload="intent"` nos links do app-sidebar.
- Medir antes e depois com Playwright: o tempo de troca de conversa e o número de requisições por mensagem recebida, nas partes acessíveis sem login.

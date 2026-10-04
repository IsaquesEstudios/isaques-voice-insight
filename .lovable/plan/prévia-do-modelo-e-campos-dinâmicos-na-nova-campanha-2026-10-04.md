# Prévia do modelo e campos dinâmicos na nova campanha

Na janela **Nova campanha** de Disparos, ao escolher um modelo aprovado, mostrar logo abaixo o conteúdo completo do modelo: cabeçalho, texto, rodapé e botões quando existirem. Destacar os espaços `{{1}}`, `{{2}}` etc. dentro do próprio texto, para ficar claro o que mudará para cada destinatário.

Depois de carregar o CSV, mostrar um seletor para cada espaço variável do modelo, com os nomes das colunas disponíveis. Identificar separadamente variáveis do cabeçalho e do corpo; manter o mapeamento de nome e telefone já existente. Usar a primeira linha válida do CSV para mostrar uma **prévia preenchida** da mensagem, atualizada a cada escolha de coluna, sem enviar nada.

Antes de permitir o disparo ou agendamento, indicar campos sem coluna escolhida ou com valores vazios nos contatos e impedir o envio incompleto. Ao trocar de modelo ou de arquivo, limpar associações antigas que não se aplicam mais. Manter a janela rolável e adequada a telas menores.

## Detalhes técnicos

- Ajustar a interface da campanha em `src/routes/_authenticated/whatsapp-disparos.tsx`, aproveitando os componentes retornados pela Meta e o leitor de CSV existentes.
- Preservar o mapeamento já usado para variáveis do corpo; se o cabeçalho de texto tiver variável, encaminhar seu valor por contato ao envio. Adaptar apenas o trecho necessário em `src/lib/whatsapp-disparos.functions.ts` e `src/lib/whatsapp-disparos.server.ts`, sem mudar a estrutura das demais páginas ou do banco.
- Exibir cabeçalhos de mídia como indicação visual e manter o campo de link já existente; não tratar arquivos do CSV como mídia enviada automaticamente. Botões estáticos aparecem na prévia, mas não criam novos campos.
- Conferir no navegador a seleção do modelo, o mapeamento, a prévia com dados reais e os estados de erro com CSV incompleto.

# Adaptação mobile do Dashboard

## Objetivo
Reorganizar e compactar a página inicial em telas de celular, mostrando mais informações úteis sem exigir tanta rolagem. O desktop, os dados, os filtros de período e as demais páginas permanecem como estão.

## Ajustes

### 1. Cabeçalho mais eficiente
- Manter “Visão geral” e o seletor de período na mesma linha sempre que houver espaço, com o texto podendo encolher sem sobrepor o seletor.
- Reduzir os espaçamentos verticais e o texto auxiliar apenas no mobile.
- Evitar quebra ou corte do título e do seletor em telas estreitas.

### 2. Indicadores em grade compacta
- Distribuir os cinco indicadores em duas colunas no celular; o indicador de Tokens de IA ocupa a largura inteira por ter mais detalhes.
- Compactar espaçamentos, número, ícone e textos auxiliares no mobile, preservando títulos, valores e significados.
- Reduzir a área reservada à comparação quando ela não possui dados, sem remover comparações válidas em outros usos do componente.
- Manter no desktop o modelo visual atual: ícone azul circular, número em destaque e borda discreta.

### 3. Gráfico e atividades com melhor distribuição
- Manter “Atividade por canal” em largura total, com altura e espaçamentos menores no celular.
- Ajustar a legenda e os rótulos para permanecerem legíveis sem gerar rolagem horizontal.
- Apresentar “Atividade recente” logo após o gráfico, com linhas compactas, textos truncados com segurança e horários/status preservados.
- Não reservar no mobile o grande espaço vazio do card “Novo card”; ele permanece no desktop até receber um conteúdo definido.
- Remover no mobile a dependência de altura calculada pela janela, deixando o conteúdo crescer naturalmente; o comportamento atual do desktop será preservado.

## Validação
- Conferir o Dashboard em larguras de celular, incluindo 393 px, e em uma tela estreita adicional.
- Verificar leitura, toque no seletor, ausência de rolagem horizontal e ordem dos blocos.
- Conferir também o desktop para garantir que a grade e os cartões atuais não regrediram.

## Detalhes técnicos
- Ajustes principais em `src/routes/_authenticated/dashboard.tsx` e nos componentes visuais de `src/components/dashboard/`.
- O comportamento compacto do indicador será opcional e ativado somente no Dashboard, evitando alterações em outras páginas que reutilizam o componente.
- Usar os tokens e componentes do design system, sem alterar consultas, regras de negócio ou dados do painel.

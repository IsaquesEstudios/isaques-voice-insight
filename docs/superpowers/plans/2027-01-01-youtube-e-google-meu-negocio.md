# YouTube e Google Meu Negócio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deixar YouTube e Google Meu Negócio funcionando no painel, visíveis só para contas liberadas, prontos para gravar o vídeo de aprovação do Google.

**Architecture:** Uma conexão Google por serviço, separada da Agenda, numa tabela própria. Cada rede tem um módulo de servidor que fala com a API e um arquivo de funções para as telas. A fila de publicações existente passa a escolher o envio pela rede.

**Tech Stack:** TanStack Start, React Query, Supabase externo (`chatDb`), Gemini (chave do cliente), testes `bun test` com PGlite.

**Spec:** docs/superpowers/specs/2027-01-01-youtube-e-google-meu-negocio-design.md

> **Mudança em 01/01/2027:** a pessoa pediu as telas em Em breve, abertas, para o Google acessar. As partes sobre conta liberada (`REDES_GOOGLE_CONTAS`, `exigirRedeGoogle`) deixaram de valer.

## Global Constraints
- Trabalhar numa worktree com a branch `youtube-google-negocio`, criada de `origin/main`. Não enviar ao GitHub, não publicar, não aplicar SQL no banco real.
- Textos em português do Brasil, simples. Nada de dados de exemplo nas telas.
- Redes no banco e no código: `youtube` e `google_negocio`. Tipos: `VIDEO`; `NOVIDADE`, `OFERTA`, `EVENTO`.
- Permissões: YouTube `youtube.force-ssl` + `yt-analytics.readonly`; Google Meu Negócio `business.manage`; ambas com `openid email`. Nunca usar `include_granted_scopes`.
- Retorno do Google: `https://app.omniasyn.com/api/public/google-redes/callback`.
- Códigos de acesso só criptografados (`encryptApiKey`/`decryptApiKey`) e nunca devolvidos à tela nem gravados em log.
- Toda função de servidor usa `exigirRedeGoogle(pagina)`, que confere assinatura, permissão e conta liberada.
- Um canal e uma empresa por cliente. Vídeo até 100 MB, foto JPEG até 8 MB.
- A IA só sugere; enviar exige clique.
- Arquivos de tela usam os componentes e espaçamentos das telas do Instagram; usar a skill `impeccable` nas Tasks 5 e 8.
- `bun` não está instalado: rodar com `npx --yes bun test` e guardar o PGlite fora do projeto, na pasta temporária da sessão.

## Review Focus
1. Mesma conta Google na Agenda e no YouTube: desconectar um não pode derrubar o outro (Task 2).
2. Resposta perdida no fim do envio de um vídeo: não pode publicar duas vezes (Task 4).
3. Cliente sem canal, sem empresa ou que desmarcou uma permissão: mensagem clara, sem conexão pela metade (Task 2).
4. Limite diário do YouTube esgotado: avisar e não repetir (Task 3).
5. Vídeo com comentários desativados ou empresa não verificada: o resto da tela continua funcionando (Tasks 3 e 6).

---

### Task 1: Banco e liberação por conta
**Files:** Create `docs/migrations/20270101_youtube_google_negocio.sql`, `src/lib/redes-google-regras.ts`, `src/lib/redes-google-acesso.server.ts`, `src/lib/redes-google-middleware.ts`. Modify `src/lib/equipe.ts`, `src/lib/publicacoes-regras.ts`. Test `src/lib/redes-google-regras.test.js`, `src/lib/redes-google-banco.test.js`.

**Interfaces — Produces:**
- `type ServicoGoogle = "youtube" | "google_negocio"`
- `contaLiberada(lista: string | undefined, userId: string): boolean`
- `exigirRedeGoogle(pagina: string)`: `exigirPagina(pagina)` mais `contaLiberada(process.env["REDES_GOOGLE_CONTAS"], context.userId)`
- Tabela `google_redes_conexoes`: `user_id, servico, email, access_ciphertext, refresh_ciphertext, expires_at, conta_id, conta_nome, conta_dados jsonb, atualizado_em`; chave `(user_id, servico)`

- [ ] Testes das regras: lista ausente ou vazia libera ninguém; `"a, b"` libera `a` e `b`; `"*"` libera todos; `podeAcessar("/youtube-metricas", colaborador sem permissão)` é `false`.
- [ ] Testes no PGlite, aplicando a migração de 20261223 e depois a nova, duas vezes: conexão sem `conta_id` não cria linha em `redes_contas`; escolher a conta cria; trocar de empresa desativa a anterior e encerra os agendamentos dela com erro; apagar a conexão desativa; destinos do Instagram existentes continuam iguais.
- [ ] Rodar e ver falhar.
- [ ] Migração: ampliar `redes_contas_rede` e `publicacao_destinos_formato`; criar a tabela com acesso só do servidor; gatilho próprio `google_redes_espelhar` com as mesmas regras de `redes_contas_sincronizar`, lendo a rede de `servico` e ignorando `conta_id` nulo. Nas restrições `pronto` e `processando`, manter as regras atuais para Instagram, Facebook e TikTok; para as redes novas, `publicando` dispensa `container_id` e `recebido_em`.
- [ ] Acrescentar as páginas em `SECOES_EQUIPE`: `/youtube-{metricas,comentarios,publicar,configuracoes}` e `/google-negocio-{metricas,avaliacoes,publicar,configuracoes}`. A tela Equipe só mostra essas seções para conta liberada.
- [ ] Ampliar `Rede` e `NOMES_REDE` (`YouTube`, `Google Meu Negócio`). `REDES_PUBLICACAO` só muda nas Tasks 4 e 7.
- [ ] Testes passam, incluindo `equipe.test.js` e `publicacoes-fila.test.js`. Commit.

### Task 2: Conectar e desconectar
**Files:** Create `src/lib/redes-google-conexao.server.ts`, `src/lib/redes-google.functions.ts`, `src/routes/api/public/google-redes/callback.ts`. Modify `src/lib/google-agenda.functions.ts` (só a desconexão). Test `src/lib/redes-google-conexao.test.js`.

**Interfaces — Produces:**
- `tokenRedeGoogle(userId, servico): Promise<{ token: string; contaId: string; dados: Record<string, unknown> }>`; lança `ErroRede("Conecte novamente…", "definitivo")` quando o Google responde `invalid_grant`
- `podeRevogar(userId, email, origem: ServicoGoogle | "agenda"): Promise<boolean>`
- Funções de tela: `urlConexaoRedeGoogle({ servico })`, `statusRedeGoogle({ servico })`, `contasDisponiveis({ servico })`, `escolherConta({ servico, contaId })`, `desconectarRedeGoogle({ servico })`, `redesGoogleLiberadas()`

- [ ] Testes: o endereço de conexão tem exatamente as permissões do serviço e não tem `include_granted_scopes`; retorno com assinatura alterada, vencida ou sem o cookie do mesmo navegador é recusado; permissão desmarcada não salva e volta com `permissao`; conta sem canal volta com `sem_canal`; nada de código de acesso nas respostas das funções.
- [ ] Testes da retirada: com a mesma conta Google também na Agenda, desconectar o YouTube apaga os dados e **não** chama o endereço de revogação; sendo a única conexão, chama. O mesmo ao desconectar a Agenda.
- [ ] Rodar e ver falhar.
- [ ] Implementar. O estado assinado leva cliente, serviço, validade de 10 minutos e um código também gravado em cookie `HttpOnly; Secure; SameSite=Lax`. Revogar no Google vale para o aplicativo inteiro; por isso a regra de `podeRevogar`. Quando não revogar, a tela informa o endereço `https://myaccount.google.com/permissions`.
- [ ] YouTube escolhe o canal devolvido por `channels.list?mine=true`. Google Meu Negócio lista contas e empresas com todas as páginas de resultado; guarda `contaPai`, `placeId`, `mapsUri` e `newReviewUri` em `conta_dados`.
- [ ] Testes passam. Commit.

### Task 3: YouTube — métricas e comentários
**Files:** Create `src/lib/youtube.server.ts`, `src/lib/youtube.functions.ts`, `src/lib/resposta-sugerida.server.ts`. Test `src/lib/youtube.test.js`, `src/lib/resposta-sugerida.test.js`.

**Interfaces — Produces:**
- `erroYoutube(corpo, http): ErroRede`
- `metricasYoutube({ dias: 7 | 28 | 90 }): { visualizacoes, minutos, inscritosGanhos, inscritosPerdidos, inscritos: number | null, porDia: { dia, visualizacoes }[], videos: { id, titulo, visualizacoes, minutos }[] }`
- `comentariosYoutube({ pagina?: string }): { itens: { id, videoId, videoTitulo, autor, texto, em, respostas: { autor, texto }[], podeResponder }[], proxima: string | null }`
- `responderComentarioYoutube({ comentarioId, texto }): { id }`
- `sugerirResposta({ apiKey, tipo: "comentario" | "avaliacao", texto, nota?, negocio }): Promise<string>` e a função de tela `sugerirRespostaYoutube({ comentarioId })`

- [ ] Testes: `quotaExceeded` e `rateLimitExceeded` diários viram "O limite diário do YouTube acabou. Ele volta amanhã." sem nova chamada; inscritos ocultos viram `null`; canal sem dados devolve zeros; `commentsDisabled` não derruba a lista; responder comentário de outro canal é recusado; texto vazio é recusado.
- [ ] Testes da sugestão: o texto do comentário entra como dado, separado das instruções; sem chave Gemini, a mensagem manda para Integrações; a função não envia nada à rede social.
- [ ] Rodar e ver falhar; implementar usando `commentThreads.list` com `allThreadsRelatedToChannelId`; testes passam. Commit.

### Task 4: YouTube — publicação
**Files:** Create `src/lib/publicacoes-youtube.ts` (regras), `src/lib/publicacoes-youtube.server.ts` (envio). Modify `publicacoes-fila.server.ts`, `publicacoes-regras.ts`, `instagram-publicacoes.functions.ts`. Test `src/lib/publicacoes-youtube.test.js` e novos casos em `publicacoes-fila.test.js`.

**Interfaces — Produces:**
- `OpcoesYoutube = { titulo: string; visibilidade: "public" | "unlisted" | "private"; infantil: boolean }`
- `normalizarYoutube(entrada, agora?): EntradaPostagem` — um vídeo; título de 1 a 100 caracteres sem `<` ou `>`; descrição até 5.000 bytes sem `<` ou `>`; `infantil` obrigatório
- `passoYoutube(d: LinhaDestino, ferramentas): Promise<LinhaDestino | null>`

- [ ] Testes das regras acima e `contaId` no formato `UC` + 22 caracteres; o formato do Instagram continua exigindo só números.
- [ ] Testes da fila: agendado para daqui a 10 minutos não sai antes da hora; arquivo de 20 MB vai em partes e continua da parte confirmada depois de uma queda; resposta perdida no fim, com a sessão informando vídeo criado, termina publicada com **uma** criação; sessão vencida depois de todos os bytes enviados vira erro pedindo para conferir no YouTube; limite diário vira erro claro sem repetição; um destino do Instagram na mesma rodada segue normal.
- [ ] Rodar e ver falhar.
- [ ] Implementar: abrir a sessão e guardar o endereço em `container_id` (`processando`); consultar a sessão antes de cada retomada; enviar partes de 8 MB lidas por faixa do arquivo guardado, parando após 25 segundos por rodada; antes da última parte, gravar `publicando`; ao receber o vídeo, gravar `publicado`, `media_id`, `recebido_em` e `https://youtu.be/<id>`. O endereço da sessão nunca vai para tela ou log.
- [ ] `passo()` escolhe pela rede, sem mudar o caminho do Instagram. Liberar `youtube` em `REDES_PUBLICACAO`, conferindo no servidor se a conta está liberada.
- [ ] Testes passam, todos os do Instagram incluídos. Commit.

### Task 5: YouTube — telas
**Files:** Create `src/components/redes-google/{navegacao,conexao-card,resposta-card,lista-publicacoes}.tsx` e as rotas `src/routes/_authenticated/youtube-{metricas,comentarios,publicar,configuracoes}.tsx`. Modify `src/components/app-sidebar.tsx`. Test `src/components/app-sidebar-navigation.test.js`.

**Interfaces — Produces:** `RedeGoogleNavegacao({ servico })`, `ConexaoGoogleCard({ servico })`, `RespostaCard({ original, aoSugerir, aoEnviar })`, `ListaPublicacoes({ rede })`.

- [ ] Teste do menu: sem liberação, nenhum dos dois itens aparece; liberado, `YouTube` aparece em Redes sociais. Abrir a rota direto sem liberação mostra "Página não disponível".
- [ ] Implementar as quatro telas conforme a seção Telas do spec. Estados: carregando, não conectado, vazio, erro com "Tentar de novo", enviando. Configurações mostra links dos Termos do YouTube e da Privacidade do Google. Sugerir preenche o campo sem apagar texto digitado sem aviso.
- [ ] `npx vite build` termina sem erro e as telas são conferidas em 1280 px e 375 px. Commit.

### Task 6: Google Meu Negócio — métricas e avaliações
**Files:** Create `src/lib/google-negocio.server.ts`, `src/lib/google-negocio.functions.ts`. Test `src/lib/google-negocio.test.js`.

**Interfaces — Produces:**
- `metricasNegocio({ dias: 7 | 28 | 90 }): { busca, maps, ligacoes, rotas, site, porDia }`
- `avaliacoesNegocio({ pagina? }): { media, total, itens: { id, autor, nota: 1|2|3|4|5, texto, em, resposta: string | null }[], proxima }`
- `responderAvaliacao({ avaliacaoId, texto }): { ok: true }`, `sugerirRespostaAvaliacao({ avaliacaoId })`
- `linkAvaliacao(): { url: string | null; mensagem: string }`

- [ ] Testes: busca e Maps somam computador e celular; dia sem valor conta zero; nota `FIVE` vira 5; avaliação sem texto é aceita; resposta acima de 4.096 bytes é recusada; cota 0 vira "O Google ainda não liberou o acesso ao Google Meu Negócio."; empresa não verificada mostra aviso e mantém as outras partes; a mensagem do link é a mesma para qualquer cliente.
- [ ] Rodar e ver falhar; implementar avaliações pela API v4.9 (o Google não anunciou retirada; a nova ainda é alfa); testes passam. Commit.

### Task 7: Google Meu Negócio — publicação
**Files:** Create `src/lib/publicacoes-google-negocio.ts`, `src/lib/publicacoes-google-negocio.server.ts`. Modify os mesmos três arquivos da Task 4. Test `src/lib/publicacoes-google-negocio.test.js` e casos em `publicacoes-fila.test.js`.

**Interfaces — Produces:**
- `OpcoesNegocio = { botao?: { tipo: "BOOK"|"ORDER"|"SHOP"|"LEARN_MORE"|"SIGN_UP"|"CALL"; url?: string }; evento?: { titulo; inicio; fim }; oferta?: { cupom?; url?; termos? } }`
- `normalizarNegocio(entrada, agora?)`, `corpoPostagem(d, fotoUrl?)`, `passoNegocio(d, ferramentas)`

- [ ] Testes: texto de 1 a 1.500 caracteres; no máximo uma foto; evento e oferta exigem título, início e fim em ordem; `CALL` dispensa endereço e os demais exigem `https`; oferta não leva botão.
- [ ] Testes da fila: não sai antes da hora; resposta perdida consulta as postagens recentes e reconhece a mesma por texto e horário, sem criar outra; não encontrada vira erro pedindo para conferir no Google; postagem recusada pelo Google mostra a recusa; a foto só é apagada depois da confirmação.
- [ ] Rodar e ver falhar; implementar gravando `publicando` antes de criar; liberar `google_negocio`; testes passam. Commit.

### Task 8: Google Meu Negócio — telas
**Files:** Create `src/routes/_authenticated/google-negocio-{metricas,avaliacoes,publicar,configuracoes}.tsx`. Modify `app-sidebar.tsx` e seu teste.

- [ ] Teste do menu: item `Google Meu Negócio` só para conta liberada.
- [ ] Implementar com os componentes da Task 5. Configurações: escolher empresa, copiar link e "Enviar pelo WhatsApp", que abre uma conversa com a mensagem escrita e não envia sozinho.
- [ ] `npx vite build` sem erro; conferir em 1280 px e 375 px. Commit.

### Task 9: Documentos e conferência final
**Files:** Modify `src/content/privacidade.ts`, `src/content/termos.ts`, `src/lib/AGENTS.md`. Create `docs/google-aprovacao.md`. Test `src/content/documentos-google.test.js`.

- [ ] Teste: a privacidade cita YouTube, Google Meu Negócio, sugestões por IA, retirada do acesso e prazo de exclusão, e traz os links `https://www.youtube.com/t/terms`, `https://policies.google.com/privacy` e `https://myaccount.google.com/permissions`.
- [ ] Atualizar os textos só com o que o código faz, para a pessoa aprovar antes de publicar.
- [ ] `docs/google-aprovacao.md`: textos do pedido de acesso, justificativa em inglês de cada permissão, lista do que ativar no projeto do Google, variável `REDES_GOOGLE_CONTAS` e roteiro da gravação.
- [ ] Rodar todos os testes, `npx tsc --noEmit` e `npx vite build`; comparar falhas com as que já existiam na `main`. Conferir que nenhum segredo entrou no Git. Commit.

## Depois do plano, só com OK da pessoa
Aplicar o SQL no banco, criar a variável, publicar, testar com canal e empresa reais e gravar.

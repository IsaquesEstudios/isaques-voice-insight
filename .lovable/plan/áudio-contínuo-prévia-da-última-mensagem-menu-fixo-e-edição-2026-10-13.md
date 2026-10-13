# Áudio contínuo, prévia da última mensagem, menu fixo e edição do perfil do WhatsApp

## 1. Áudio que continua tocando
- O áudio continua tocando quando você rola a conversa, troca de conversa ou vai para outra página do painel.
- No computador, enquanto um áudio estiver tocando fora da conversa original, aparece um mini player flutuante no centro inferior da tela, com nome do contato, play/pausa, barra de progresso, tempo e botão fechar.
- Quando o áudio termina (ou você fecha), o mini player some.
- Só um áudio toca por vez: dar play em outro substitui o atual.
- No celular, o áudio continua tocando, mas o mini player não aparece.

## 2. Prévia da última mensagem na lista de conversas
- Se a última mensagem foi sua: "Você: texto...".
- Se foi do cliente: o texto dele, como hoje.
- Áudio: ícone de microfone + "Áudio" + duração (ex.: "Você: 🎤 0:12"), como no WhatsApp.
- Imagem, vídeo, documento e figurinha também ganham ícone e nome ("Foto", "Vídeo", "Documento", "Figurinha").
- Quando a duração não estiver disponível, aparece só "Áudio".

## 3. Menu lateral não fecha sozinho
- Se você abrir o menu, ele continua aberto ao trocar de seção, até você fechá-lo.
- A escolha fica salva no navegador; o padrão continua sendo o menu recolhido.

## 4. Editar perfil do WhatsApp (seção Números)
- Botão bem visível "Editar perfil do WhatsApp" em cada número conectado.
- Janela com os dados atuais já preenchidos, puxados da Meta:
  - Foto de perfil (envio de imagem com prévia)
  - Recado / Sobre (até 139 caracteres, com contador)
  - Descrição da empresa (até 512 caracteres, com contador)
  - Categoria / Setor (lista em português)
  - E-mail de contato
  - Até 2 sites
  - Endereço
- Ao salvar, envia para a Meta e mostra confirmação ou o motivo do erro em português.
- O nome de exibição não entra aqui, pois a Meta exige aprovação própria; haverá um aviso curto explicando.

## Detalhes técnicos
- Áudio: player global (contexto no shell do painel) com um único `HTMLAudioElement` fora da árvore da conversa; `PlayerAudio` em `whatsapp.tsx` passa a controlar esse player. Mini player renderizado no shell, oculto em mobile (`useIsMobile`) e oculto quando a mensagem de origem está visível.
- Prévia: usar o tipo/direção da última mensagem da conversa (consultando campos existentes; se faltar duração, ler `duration` do metadado da mídia ou do arquivo ao carregar; sem duração, mostrar "Áudio"). Ajuste no retorno da listagem de conversas em `whatsapp.functions.ts` se necessário.
- Menu: `SidebarProvider` controlado com estado persistido em `localStorage` (lido após hidratação) no `shell.tsx`.
- Perfil: novas server functions autenticadas em `whatsapp.functions.ts` via gateway: `GET /whatsapp_business_profile?fields=about,address,description,email,profile_picture_url,websites,vertical` e `POST /whatsapp_business_profile`; foto via upload retomável da Meta (handle) e envio de `profile_picture_handle`. Validação de limites com zod. Verificação de que o número pertence ao dono da conta antes de chamar a Meta.

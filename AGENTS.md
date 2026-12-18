<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Storage quota: per-owner usage is the byte size of stored WhatsApp message text and media cache, computed and cleaned by SQL functions in the external DB (docs/migrations/20261208_armazenamento.sql); limits and retention live in src/lib/armazenamento.ts and the daily cleanup is triggered by the disparos cron. Why: one source for the quota rule, and cleanup never touches the social networks.
- Instagram connections are owner-scoped in the external database with encrypted credentials; API calls resolve tokens server-side, never from browser storage. Why: connections survive new sessions without exposing or mixing account credentials.
- Instagram Direct list exclusions are browser-local, scoped by signed-in user and connected account, and hide every message up to the latest message ID at exclusion time. Why: removing a chat must not delete Meta messages or hide new interactions.
- Deleting a Direct chat also stores a per-contact cutoff (`instagram_direct_controles.historico_desde`, docs/migrations/20261208_instagram_historico_corte.sql); the AI reads only Meta messages after it and calendar events are never touched. Why: a deleted chat restarts the AI context without mixing with scheduling data.
- Direct layout styles are scoped to its page and containing main element. Why: the chat fills the available panel without changing other dashboard pages.
- Instagram Direct automation uses signed Meta webhooks, owner-scoped agent/control/run rows in the external database and rechecks human takeover before sending. Why: replies continue with the page closed without crossing accounts or overriding human attendance.
- Instagram Direct subscribes the connected Facebook Page to messaging events on connection/AI activation; run failures use closed safe status codes surfaced to the owner. Why: messages reach automation and failures remain visible without exposing provider payloads or overriding manual pauses.
- Instagram contact profiles are scoped by owner, connected account and IGSID; avatars use private storage and freshly signed URLs, and versioned summary caches are optional for displaying fetched data. Query basic messaging fields with per-field fallback and only summary Business Discovery fields. Why: unavailable optional data or caching must not hide an authorized contact profile or expose another account's data.
- WhatsApp conversation filters are applied server-side before returning each page; pinned conversations are browser-local and scoped to the signed-in user. Why: searches and pagination stay within the selected filter without mixing local preferences.
- Responder filters exclude persisted completed/closed attendance in addition to active AI; Direct records AI completion separately from human transfer in run status. Why: completion must not look like a manual pause requiring a reply.

- Subscriptions (`assinaturas`) and affiliate tables live in the external DB (chatDb); the Stripe webhook writes them server-side. Why: login and all app data are external.
- Collaborators: the external auth middleware maps a member login to the owner account (context.userId = owner), so all data stays scoped to the owner; module visibility uses src/lib/equipe.ts. Why: one account, many staff logins.
- WhatsApp flows run in the webhook before the AI (src/lib/whatsapp-fluxos.server.ts); per-conversation state lives in whatsapp_fluxo_execucoes and restarts only after "Encerrar atendimento". Why: deterministic routing first, AI as fallback.
- Leads live in the external DB table `leads` and are created only by AI attendants via src/lib/leads-ia.server.ts (captured fields, agent, channel); no manual lead buttons in conversations, the Leads page only edits status/notes. Why: one automatic source of leads across all channels.
- WhatsApp number aliases are stored locally in external `whatsapp_numeros.nome` and omitted from Meta sync upserts; template number filters resolve the owner's WABA server-side. Why: preserve user labels and respect Meta's account-level template ownership.
- WhatsApp status polling registers only owner-linked, property-verified Cloud API numbers, then reads operational status again; connected coexistence numbers bypass registration. Why: automatic activation must not invent connectivity or disrupt the mobile app.
- Authentication actions on the access page pass a fresh Turnstile token to external auth and invalidate it after each attempt; external auth must enforce CAPTCHA validation. Why: browser gating alone is not a security boundary and tokens are single-use.
- Assistant business instructions use one prompt; legacy subjects and transfer conditions are merged verbatim on edit and generation, and cleared only after saving their unified content. Why: remove subject routing without losing existing business rules.
- Assistant temperature is an owner-scoped external agent column, defaulting safely when absent; Gemini and compatible OpenAI models receive it, while models without temperature support omit it. Why: keep one setting across channels without breaking reserve replies.
- The WhatsApp webhook acks Meta at once and processes via ctx.waitUntil (src/lib/segundo-plano.server.ts); failed AI runs retry on later calls; a paused AI returns only on "Encerrar atendimento" or 24h (phone takeover tagged "celular": 24h after the last outbound; panel pause clears the tag; flows keep a pause). Why: Meta retries slow webhooks and pauses must hold.
- WhatsApp recovery: a safety-net round (rodadaRecuperacao in the webhook route, POST ?recuperar=1 with x-cron-secret, triggered by the disparos cron and self-throttled to every 5 min) answers conversations from the last 24h whose last message is from the client, gated by src/lib/recuperacao-regras.ts; finished conversations reopen after 6h, transferred ones after 24h. Why: no client left unanswered without overriding handoffs.
- Social pages use the shared header: identity left, subpages right; identity first on mobile. Why: consistent navigation.
- Instagram Direct events (text, story replies/mentions, media, shares, postbacks, ads) are normalized by src/lib/instagram-eventos.ts for both webhook and Graph reads; optional Graph message fields fall back to basic fields. Why: every interaction type is answerable without a Meta field refusal breaking the list.
- Instagram pages: Direct (chat, default), Métricas, Configurações (connection + account-wide AI); empty states appear only after the connection query resolves and data uses cached queries. Why: no flashing of the wrong screen when navigating.
- Completed-attendance notifications copy the attendant's final "Campo: valor" block verbatim (src/lib/notificacoes-atendimento.ts), using AI only as a no-omission fallback. Why: summaries dropped key values like installments, and the rule must work for any business segment.
- AI meeting scheduling is per-assistant (`whatsapp_ai_agents.reunioes`, src/lib/agenda-ia.ts): the AI tells clients the service window (not the slot list), accepts allowed slots minus busy entries, counter-proposes the nearest free slot, proposes with [[PROPOR_REUNIAO]] and books only on [[CONFIRMAR_REUNIAO: nome; telefone; email]] against a re-checked pending proposal; client data goes to external `reunioes_clientes` for lookups and the cron WhatsApp reminder. Why: never book or promise unconfigured actions, and calendar events carry no client identity.
- Assistant capture is configured in Options; disabling saves an empty capture-field list through the existing contract, retaining drafts only while editing. Why: keep optional capture compatible with existing agents without changing the database.
- Instagram Direct transfers are recorded as run status `transferred`; the shared "Aguardando atendente" list reads them for 24h and they clear on a human reply (panel or Instagram echo) or when the AI is re-enabled; the team WhatsApp notice is sent from the owner's own WhatsApp number. Why: one alert for every channel without a new table.


- Isolate SidebarInset stacking. Why: keep search behind sidebar.

- Meta Ads uses separate encrypted external owner credentials and owner-only writes; verify account membership server-side. Why: isolate ads from social channels.

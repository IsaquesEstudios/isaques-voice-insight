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

- TikTok uses direct provider OAuth, environment credentials, encrypted tokens and the external owner-scoped database, without Lovable connectors. Why: the integration must remain portable to another host.
- Instagram connections are owner-scoped in the external database with encrypted credentials; API calls resolve tokens server-side, never from browser storage. Why: connections survive new sessions without exposing or mixing account credentials.
- Instagram Direct list exclusions are browser-local, scoped by signed-in user and connected account, and hide every message up to the latest message ID at exclusion time. Why: removing a chat must not delete Meta messages or hide new interactions.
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
- AI subject modules use recent client messages, explicit triggers, related Portuguese terms and exclusive instruction vocabulary, ignoring shared behavioral vocabulary; terms are derived in memory even for existing subjects without triggers, and only the active subject is sent to Gemini. Why: recognize everyday wording without another AI call or changing saved prompts.
- Prompt optimization extracts shared behavioral rules separately and deterministically includes them in the base prompt and every subject, rejecting oversized output rather than truncating. Why: preserve identity and constraints regardless of the active subject.
- The WhatsApp webhook acknowledges Meta immediately and processes in background via ctx.waitUntil (src/lib/segundo-plano.server.ts); phone-app takeover is tagged "celular" and expires after 6h without a human message; failed AI runs are retried on later webhook calls. Why: Meta retries slow webhooks and permanent takeovers left leads unanswered.
- WhatsApp recovery: a safety-net round (rodadaRecuperacao in the webhook route, POST ?recuperar=1 with x-cron-secret, triggered by the disparos cron and self-throttled to every 5 min) answers conversations from the last 24h whose last message is from the client, gated by src/lib/recuperacao-regras.ts; finished/redirected conversations reopen only after 6h. Why: no client left unanswered without overriding handoffs.
- Social-network pages share one sidebar entry per network and a common two-column header for local selectors and route links, stacking on mobile. Why: keep the sidebar compact and navigation consistent as networks grow.
- Instagram Direct events (text, story replies/mentions, media, shares, postbacks, ads) are normalized by src/lib/instagram-eventos.ts for both webhook and Graph reads; optional Graph message fields fall back to basic fields. Why: every interaction type is answerable without a Meta field refusal breaking the list.
- Instagram pages: Direct (chat, default), Métricas, Configurações (connection + account-wide AI); empty states appear only after the connection query resolves and data uses cached queries. Why: no flashing of the wrong screen when navigating.
- Completed-attendance notifications copy the attendant's final "Campo: valor" block verbatim (src/lib/notificacoes-atendimento.ts), using AI only as a no-omission fallback. Why: summaries dropped key values like installments, and the rule must work for any business segment.
- AI meeting scheduling is a per-assistant system feature (`whatsapp_ai_agents.reunioes`, src/lib/agenda-ia.ts): the AI only offers slots computed from the real calendar, proposes with [[PROPOR_REUNIAO]] and books only on [[CONFIRMAR_REUNIAO]] against a stored, re-checked pending proposal; when off, the prompt forbids claiming a booking. Why: never book or promise unconfigured actions, regardless of the business prompt.

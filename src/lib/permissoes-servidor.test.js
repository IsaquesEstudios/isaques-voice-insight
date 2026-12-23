// Toda função chamada pelo navegador precisa conferir a permissão do colaborador ou estar listada aqui, com motivo.
import { expect, mock, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";

const DISPENSADAS = {
  // Abertas a visitantes (link de reunião, ata e afiliado) ou protegidas pelo próprio token da sala.
  "livekit.functions.ts": ["callLivekitMeetingAgent", "dismissLivekitMeetingAgent", "setMeetingPresenter", "getMeetingState", "endLivekitMeeting", "requestMeetingJoin", "getMeetingJoinRequestStatus", "getMeetingSummary",
    // Ligações: módulo ainda em construção.
    "listLivekitAgents", "createLivekitAgent", "updateLivekitAgent", "deleteLivekitAgent", "startLivekitCall"],
  "ligacao.functions.ts": "*", "atendente-ia.functions.ts": "*", "numbers.functions.ts": "*",
  "afiliados.functions.ts": ["registrarCliqueAfiliado", "registrarIndicacao"],
  // Da própria pessoa logada, ou situação da conta que todas as telas mostram.
  "profile.functions.ts": "*", "dashboard.functions.ts": "*",
  "payments.functions.ts": ["getMinhaAssinatura"],
  "contas-extras.functions.ts": "*", // titular conferido dentro da função
  "equipe.functions.ts": "*", // exigirAdmin
  "instagram.functions.ts": ["obterConfigInstagram", "statusConexaoInstagram"],
};

test("nenhuma função fica sem conferência de permissão", () => {
  const abertas = [];
  for (const arquivo of readdirSync(import.meta.dir).filter((a) => a.endsWith(".functions.ts"))) {
    const livres = DISPENSADAS[arquivo];
    if (livres === "*") continue;
    for (const trecho of readFileSync(`${import.meta.dir}/${arquivo}`, "utf8").split("export const ").slice(1)) {
      const nome = trecho.match(/^(\w+) = createServerFn/)?.[1];
      if (!nome || livres?.includes(nome)) continue;
      const guarda = trecho.split(".handler(")[0].match(/middleware\(\[(\w+)/)?.[1] ?? "";
      if (!/^(exigirPagina|exigirPaginaSemAssinatura|require(Publicacoes|Facebook\w*|Marketing|DonoMarketing))$/.test(guarda)) abertas.push(`${arquivo}: ${nome}`);
    }
  }
  expect(abertas).toEqual([]);
});

test("colaborador só passa nas páginas liberadas; dono e administrador passam em todas", async () => {
  const cadeia = () => { const c = { middleware: () => c, server: (f) => f }; return c; };
  mock.module("@tanstack/react-start", () => ({ createMiddleware: cadeia }));
  mock.module("@/integrations/supabase/external-auth-middleware", () => ({ requireSupabaseAuth: {} }));
  const { exigirPagina, exigirPaginaSemAssinatura } = await import("./permissao-middleware");
  const chamar = (guarda, context) => guarda({ context, next: () => "passou" });
  const colaborador = { isOwner: false, memberPermissions: ["whatsapp.conversas", "outros.agenda"] };
  expect(await chamar(exigirPagina("/agenda"), colaborador)).toBe("passou");
  expect(await chamar(exigirPagina(["/whatsapp-grupos", "/whatsapp"]), colaborador)).toBe("passou");
  for (const p of ["/leads", "/chaves-api", "/whatsapp-numeros"]) await expect(chamar(exigirPagina(p), colaborador)).rejects.toThrow("permissão");
  await expect(chamar(exigirPaginaSemAssinatura("/cobranca"), colaborador)).rejects.toThrow("permissão");
  await expect(chamar(exigirPagina("/leads"), { isOwner: false, memberPermissions: null })).rejects.toThrow("permissão");
  expect(await chamar(exigirPagina("/leads"), { isOwner: true, memberPermissions: null })).toBe("passou");
});

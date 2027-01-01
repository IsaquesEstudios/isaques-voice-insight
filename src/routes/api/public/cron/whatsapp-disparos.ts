import { createFileRoute } from "@tanstack/react-router";

// Endereço chamado pelo agendamento (pg_cron) para enviar campanhas, lembretes e publicações na hora.
async function executar(request: Request) {
  const segredo = process.env["DISPAROS_CRON_SECRET"];
  if (!segredo) return new Response("Agendamento não configurado.", { status: 500 });

  const url = new URL(request.url);
  const enviado =
    request.headers.get("x-cron-secret") ?? url.searchParams.get("secret") ?? "";
  if (enviado !== segredo) return new Response("Não autorizado", { status: 401 });

  const { processarPendentes } = await import("@/lib/whatsapp-disparos.server");
  const { processarRetornos } = await import("@/lib/whatsapp-retorno.server");
  // Publicações nas redes: começam primeiro, para sair no horário mesmo quando o resto da rodada demora.
  const { avisarFalhas, rodadaPublicacoes, rodadaYoutube } = await import("@/lib/publicacoes-fila.server");
  const publicacoes = rodadaPublicacoes().catch(() => ({ publicacoes: 0 }));
  // Vídeos do YouTube sobem à parte, sem segurar o resto da rodada.
  const { emSegundoPlano } = await import("@/lib/segundo-plano.server");
  const { revisarConexoes } = await import("@/lib/redes-google-conexao.server");
  const videos = emSegundoPlano(rodadaYoutube().then(() => revisarConexoes()).catch((e) => console.error("youtube", e instanceof Error ? e.message : e)));
  // Disparos e lembretes também começam logo, para não esperar as outras rotinas.
  const envios = processarPendentes().catch((e) => { console.error("disparos", e instanceof Error ? e.message : e); return { campanhas: 0, lembretes: 0 }; });
  // Ligações em andamento: saldo, tempo e encerramento.
  const { acompanharLigacoes } = await import("@/lib/voz.server");
  const ligacoes = acompanharLigacoes().catch((e) => { console.error("voz", e instanceof Error ? e.message : e); return { ligacoes: 0 }; });
  // Campanhas da IA que liga: chama os próximos contatos dentro do horário.
  const { rodarCampanhas } = await import("@/lib/campanha-ia.server");
  const campanhasVoz = rodarCampanhas().catch((e) => { console.error("campanhas voz", e instanceof Error ? e.message : e); return { campanhasVoz: 0 }; });
  // Números de telefone: compras em andamento, devoluções e saldo na operadora.
  const { conferirOperadora, processarNumeros } = await import("@/lib/telnyx.server");
  const numeros = processarNumeros().catch((e) => { console.error("voz números", e instanceof Error ? e.message : e); return 0; });
  const operadora = conferirOperadora().catch((e) => console.error("voz operadora", e instanceof Error ? e.message : e));
  // Verificação de conversas sem resposta (a própria rodada limita a uma a cada 5 min).
  const recuperacao = await fetch(`${url.origin}/api/public/webhooks/whatsapp?recuperar=1`, {
    method: "POST",
    headers: { "x-cron-secret": segredo },
  })
    .then((r) => r.json())
    .catch((e) => ({ erro: e instanceof Error ? e.message : "falha" }));
  // Limpeza de dados antigos (a própria rotina se limita a uma execução por dia).
  const { limparArmazenamento } = await import("@/lib/armazenamento.server");
  const armazenamento = await limparArmazenamento().catch(() => ({ executado: false }));
  // Lembretes de reunião aos clientes.
  const { processarLembretesReuniao } = await import("@/lib/reunioes-lembretes.server");
  const lembretes = await processarLembretesReuniao().catch(() => ({ lembretesReuniao: 0 }));
  const pendentes = await envios;
  const postagens = { ...(await publicacoes), avisosPublicacao: await avisarFalhas().catch(() => 0) };
  // Resumo semanal por e-mail e backup semanal (cada conta é reservada no banco, sem repetir).
  const { enviarResumosSemanais } = await import("@/lib/emails-conta.server");
  const { gerarBackupsSemanais } = await import("@/lib/backup-mensagens.server");
  const resumos = await enviarResumosSemanais().catch(() => 0);
  const backups = await gerarBackupsSemanais().catch(() => 0);
  await operadora;
  await videos;
  const resultado = { ...(await ligacoes), ...(await campanhasVoz), numerosTelefone: await numeros, resumos, backups, armazenamento, ...postagens, ...lembretes, ...pendentes, ...(await processarRetornos().catch(() => ({ retornos: 0 }))), recuperacao };
  return new Response(JSON.stringify({ ok: true, ...resultado }), {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export const Route = createFileRoute("/api/public/cron/whatsapp-disparos")({
  server: {
    handlers: {
      GET: ({ request }) => executar(request),
      POST: ({ request }) => executar(request),
    },
  },
});

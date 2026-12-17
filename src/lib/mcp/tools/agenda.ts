import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { listarEventos, salvarEvento } from "@/lib/agenda.functions";
import { resposta, tentar } from "../apoio";

const dataHora = z.string().min(10).max(40);

export const listarReunioesTool = defineTool({
  name: "listar_reunioes",
  title: "Listar reuniões",
  description: "Lista as reuniões e compromissos da agenda (incluindo o Google Agenda, se conectado) em um período.",
  inputSchema: {
    de: dataHora.describe("Início do período em ISO 8601 com fuso, por exemplo 2026-12-17T00:00:00-03:00."),
    ate: dataHora.describe("Fim do período em ISO 8601 com fuso."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: ({ de, ate }) => tentar(async () => {
    const { eventos, aviso } = await listarEventos({ data: { de, ate } });
    return resposta({ aviso, reunioes: eventos.map((e) => ({ id: e.id, titulo: e.titulo, descricao: e.descricao, inicio: e.inicio, fim: e.fim, contato: e.contato, origem: e.origem })) });
  }),
});

export const agendarReuniaoTool = defineTool({
  name: "agendar_reuniao",
  title: "Agendar reunião",
  description: "Cria um compromisso na agenda da conta (vai para o Google Agenda quando ele está conectado). Não envia convite nem mensagem ao cliente.",
  inputSchema: {
    titulo: z.string().trim().min(1).max(160).describe("Título do compromisso."),
    inicio: dataHora.describe("Início em ISO 8601 com fuso, por exemplo 2026-12-18T14:00:00-03:00."),
    fim: dataHora.describe("Fim em ISO 8601 com fuso; precisa ser depois do início."),
    descricao: z.string().max(2000).optional().describe("Detalhes do compromisso."),
    contato: z.string().max(160).optional().describe("Nome ou telefone do cliente."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: ({ titulo, inicio, fim, descricao, contato }) => tentar(async () => {
    await salvarEvento({ data: { titulo, inicio, fim, descricao: descricao ?? null, contato: contato ?? null } });
    return resposta({ ok: true, titulo, inicio, fim });
  }),
});

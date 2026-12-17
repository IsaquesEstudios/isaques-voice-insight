import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { listarLeads, salvarLead } from "@/lib/leads.functions";
import { resposta, tentar } from "../apoio";

export const listarLeadsTool = defineTool({
  name: "listar_leads",
  title: "Listar leads",
  description: "Lista os leads captados pelos assistentes, do mais recente para o mais antigo, com filtro por texto ou situação.",
  inputSchema: {
    busca: z.string().max(80).optional().describe("Parte do nome, telefone ou e-mail."),
    status: z.string().max(60).optional().describe("Situação exata do lead, por exemplo novo."),
    limite: z.number().int().min(1).max(100).optional().describe("Quantidade máxima (padrão 30)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: ({ busca, status, limite }) => tentar(async () => {
    const { leads, aviso } = await listarLeads();
    const termo = busca?.trim().toLowerCase();
    const filtrados = leads.filter((l) => (!status || l.status.toLowerCase() === status.trim().toLowerCase())
      && (!termo || [l.nome, l.telefone, l.whatsapp, l.email].some((v) => v?.toLowerCase().includes(termo))));
    return resposta({ total: filtrados.length, aviso, leads: filtrados.slice(0, limite ?? 30).map((l) => ({
      id: l.id, nome: l.nome, telefone: l.telefone, whatsapp: l.whatsapp, email: l.email, status: l.status, anotacao: l.anotacao,
      origem: l.origem, criadoEm: l.created_at, dados: l.dados ?? null, assistente: l.agente_nome ?? null })) });
  }),
});

export const atualizarLeadTool = defineTool({
  name: "atualizar_lead",
  title: "Atualizar lead",
  description: "Altera a situação ou a anotação de um lead existente. Leads novos são criados somente pelos assistentes durante o atendimento.",
  inputSchema: {
    id: z.string().uuid().describe("Identificador do lead (veja listar_leads)."),
    status: z.string().trim().min(1).max(60).optional().describe("Nova situação."),
    anotacao: z.string().max(4000).optional().describe("Nova anotação (substitui a atual)."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: ({ id, status, anotacao }) => tentar(async () => {
    if (status === undefined && anotacao === undefined) throw new ToolError("Informe a nova situação ou a nova anotação do lead.");
    const { leads } = await listarLeads();
    const atual = leads.find((l) => l.id === id);
    if (!atual) throw new ToolError("Lead não encontrado nesta conta. Confira o identificador em listar_leads.");
    const salvo = await salvarLead({ data: { id, nome: atual.nome, telefone: atual.telefone, email: atual.email, whatsapp: atual.whatsapp,
      origem: atual.origem, status: status ?? atual.status, anotacao: anotacao ?? atual.anotacao } });
    return resposta({ ok: true, lead: { id: salvo.id, nome: salvo.nome, status: salvo.status, anotacao: salvo.anotacao } });
  }),
});

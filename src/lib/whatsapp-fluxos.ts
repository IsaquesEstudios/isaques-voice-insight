// Tipos compartilhados dos Fluxos do WhatsApp (seguros para o navegador).
export type FluxoOpcao = { id: string; rotulo: string; membroId: string | null };

type Pos = { x: number; y: number };

export type FluxoNo =
  | { id: string; type: "inicio"; position: Pos; data: Record<string, never> }
  | { id: string; type: "mensagem"; position: Pos; data: { texto: string } }
  | { id: string; type: "menu"; position: Pos; data: { pergunta: string; opcoes: FluxoOpcao[] } }
  | { id: string; type: "ia"; position: Pos; data: { pergunta: string } }
  | { id: string; type: "avaliacao"; position: Pos; data: { mensagem: string } };

export type FluxoLigacao = { id: string; source: string; target: string; sourceHandle?: string | null };

export type FluxoDefinicao = { nodes: FluxoNo[]; edges: FluxoLigacao[] };

export const FLUXO_INICIAL: FluxoDefinicao = {
  nodes: [{ id: "inicio", type: "inicio", position: { x: 40, y: 160 }, data: {} }],
  edges: [],
};

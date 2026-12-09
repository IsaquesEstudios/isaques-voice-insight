import { MODELO_CONVITE_CORPO, MODELO_CONVITE_EQUIPE, convitePodeEnviar } from "./equipe-convite";
const GRAPH = "https://graph.facebook.com/v26.0";
export async function modeloConvite(token: string, wabaId: string, criar: boolean) {
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const components = [{ type: "BODY", text: MODELO_CONVITE_CORPO, example: { body_text: [["Maria Souza", "https://app.omniasyn.com/reset-password"]] } }];
  const r = await fetch(`${GRAPH}/${wabaId}/message_templates?name=${MODELO_CONVITE_EQUIPE}&fields=id,name,status,language,components`, { headers });
  if (!r.ok) throw new Error("Não foi possível consultar o template de convite na Meta.");
  const j = await r.json() as { data?: { id?: string; name: string; status: string; language: string; components?: { type: string; text?: string }[] }[] };
  const atual = j.data?.find((t) => t.name === MODELO_CONVITE_EQUIPE && t.language === "pt_BR");
  if (atual) {
    const corpo = atual.components?.find((c) => c.type === "BODY")?.text;
    // Um modelo rejeitado com o texto antigo é corrigido no lugar e volta para análise da Meta.
    if (!criar || atual.status !== "REJECTED" || !atual.id || corpo === MODELO_CONVITE_CORPO) return atual.status;
    const e = await fetch(`${GRAPH}/${atual.id}`, { method: "POST", headers, body: JSON.stringify({ components }) });
    if (!e.ok) throw new Error(`A Meta recusou a correção do template de convite (${e.status}). Confira os templates do seu WhatsApp.`);
    return "PENDING";
  }
  if (!criar) return "NAO_CRIADO";
  const c = await fetch(`${GRAPH}/${wabaId}/message_templates`, {
    method: "POST", headers,
    body: JSON.stringify({ name: MODELO_CONVITE_EQUIPE, language: "pt_BR", category: "UTILITY", components }),
  });
  if (!c.ok) throw new Error(`A Meta recusou a criação do template de convite (${c.status}). Confira os templates do seu WhatsApp.`);
  const criado = await c.json() as { status?: string };
  return criado.status ?? "PENDING";
}
export async function enviarConviteMeta(token: string, phoneNumberId: string, wabaId: string, telefone: string, nome: string, link: string) {
  if (!convitePodeEnviar(await modeloConvite(token, wabaId, false))) throw new Error("O template de convite precisa estar aprovado pela Meta antes do envio.");
  const r = await fetch(`${GRAPH}/${phoneNumberId}/messages`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: telefone, type: "template", template: { name: MODELO_CONVITE_EQUIPE, language: { code: "pt_BR" }, components: [{ type: "body", parameters: [{ type: "text", text: nome }, { type: "text", text: link }] }] } }),
  });
  // Never log response bodies: a provider may echo the secret activation URL.
  if (!r.ok) throw new Error(`A Meta recusou o envio do convite (${r.status}). Confira a conexão e a situação do template.`);
  const j = await r.json() as { messages?: { id: string }[] };
  const id = j.messages?.[0]?.id;
  if (!id) throw new Error("A Meta não confirmou a aceitação do convite. Verifique antes de tentar novamente.");
  return id;
}

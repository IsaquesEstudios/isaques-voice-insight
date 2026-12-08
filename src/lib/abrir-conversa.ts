/** Pedido para abrir uma conversa específica ao chegar na tela do WhatsApp. */
export const abrirConversaPendente: { id: string | null } = { id: null };
export const EVENTO_ABRIR_CONVERSA = "omniasyn-abrir-conversa";

/** Pedido para abrir o contato (IGSID) ao chegar na tela do Direct do Instagram. */
export const abrirDirectPendente: { igsid: string | null } = { igsid: null };
export const EVENTO_ABRIR_DIRECT = "omniasyn-abrir-direct";

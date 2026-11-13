// Preferências de notificação salvas neste navegador.
const CHAVE_SOM = "omniasyn:som-mensagens-whatsapp";

export function somMensagensAtivo(): boolean {
  if (typeof window === "undefined") return true;
  return window.localStorage.getItem(CHAVE_SOM) !== "off";
}

export function definirSomMensagens(ativo: boolean) {
  window.localStorage.setItem(CHAVE_SOM, ativo ? "on" : "off");
}

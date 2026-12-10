/** Nome que vai em negrito no topo da mensagem enviada pelo painel; vazio quando a opção está desligada. */
export function assinaturaMensagem(e: {
  principal: boolean;
  nomeConta?: string | null;
  membroNome?: string | null;
  membroFuncao?: string | null;
  /** Opção "Nome no topo das mensagens" do colaborador; ausente vale como ativa. */
  assinar?: boolean | null;
}) {
  let nome = "";
  if (e.principal) nome = (e.nomeConta ?? "").trim();
  else if (e.assinar !== false && e.membroNome) nome = e.membroFuncao ? `${e.membroNome} - ${e.membroFuncao}` : e.membroNome;
  return nome
    .replace(/\*/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/(^|[\s\-(])(\p{L})/gu, (_m, p: string, l: string) => p + l.toLocaleUpperCase("pt-BR"));
}

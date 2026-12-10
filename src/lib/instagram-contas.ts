/** Decide o que fazer com as contas liberadas pela Meta: renova as já conectadas e só adiciona novas enquanto houver vaga no plano. */
export function planejarConexoes(existentes: string[], liberadas: string[], limite: number) {
  const unicas = [...new Set(liberadas)];
  const atualizar = unicas.filter((id) => existentes.includes(id));
  const novas = unicas.filter((id) => !existentes.includes(id));
  const vagas = Math.max(0, limite - existentes.length);
  return { atualizar, adicionar: novas.slice(0, vagas), foraDoPlano: Math.max(0, novas.length - vagas) };
}

export function avisoLimiteInstagram(limite: number) {
  return limite === 1
    ? "Seu plano inclui 1 conta do Instagram. Desconecte a conta atual para conectar outra."
    : `Seu plano inclui ${limite} contas do Instagram. Desconecte uma delas para conectar outra.`;
}

export function resumoContasPlano(usadas: number, limite: number) {
  return `${usadas} de ${limite} ${limite === 1 ? "conta do Instagram incluída" : "contas do Instagram incluídas"} no seu plano.`;
}

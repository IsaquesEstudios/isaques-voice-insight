import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { BarraConexaoInstagram, SeletorContaInstagram, type useInstagram } from "@/lib/instagram-conexao";
import { RedesSociaisFaixa } from "@/components/whatsapp/whatsapp-navegacao";
import { InstagramNavegacao } from "@/components/instagram/instagram-navegacao";

export const Route = createFileRoute("/seletor-teste")({ component: Teste });
const todas = [{ pageId: "p1", igId: "1", username: "lojaum" }, { pageId: "p2", igId: "2", username: "lojadois" }];
function Teste() {
  const [id, setId] = useState("1");
  const [qtd, setQtd] = useState(2);
  const contas = todas.slice(0, qtd);
  const ig = { contas, conexao: contas.find((c) => c.igId === id) ?? contas[0] ?? null, selecionar: setId, limite: qtd === 2 ? 3 : 1, podeAdicionar: qtd === 2,
    conectar: async () => {}, desconectar: async () => {}, carregando: false, verificando: false, usuarioId: "u", aviso: null } as ReturnType<typeof useInstagram>;
  return <main className="dark bg-background p-[var(--space-6)]">
    <button type="button" onClick={() => setQtd(qtd === 2 ? 1 : 2)}>alternar quantidade</button>
    <RedesSociaisFaixa navegacao={<InstagramNavegacao />}><div className="redes-sociais-identidade"><h1>Direct</h1><SeletorContaInstagram ig={ig} /></div></RedesSociaisFaixa>
    <BarraConexaoInstagram ig={ig} />
  </main>;
}

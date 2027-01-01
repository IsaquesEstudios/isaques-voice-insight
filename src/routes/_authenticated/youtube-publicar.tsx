import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Campo, PaginaRedeGoogle, titulo, useConexaoGoogle } from "@/components/redes-google/pagina";
import { CampoArquivo, ListaPublicacoes, useEnviarPublicacao } from "@/components/redes-google/publicacao";
import { Card, Input, Select, Textarea } from "@/design-system/the-cozy-codex-533835";
import { normalizarYoutube, type OpcoesYoutube } from "@/lib/publicacoes-google";

export const Route = createFileRoute("/_authenticated/youtube-publicar")({
  head: () => ({ meta: [
    { title: "Publicações do YouTube — Omniasyn" }, { name: "description", content: "Publique e agende vídeos no YouTube." },
    { property: "og:title", content: "Publicações do YouTube — Omniasyn" }, { property: "og:description", content: "Publique e agende vídeos no YouTube." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: PublicarYoutubePage,
});

function PublicarYoutubePage() { return <PaginaRedeGoogle servico="youtube" nome="Publicações"><Formulario /><ListaPublicacoes servico="youtube" /></PaginaRedeGoogle>; }

function Formulario() {
  const { conta } = useConexaoGoogle("youtube");
  const [arquivo, setArquivo] = useState<File | null>(null), [nome, setNome] = useState(""), [descricao, setDescricao] = useState("");
  const [visibilidade, setVisibilidade] = useState<OpcoesYoutube["visibilidade"]>("public"), [infantil, setInfantil] = useState("");
  const { ocupado, rodape, enviar } = useEnviarPublicacao({
    servico: "youtube", contaId: conta?.id, arquivo, conferir: normalizarYoutube,
    montar: (midias, agendadoPara) => ({ tipo: "VIDEO", legenda: descricao, midias, agendadoPara, opcoes: { youtube: { titulo: nome, visibilidade, infantil: infantil === "" ? undefined as never : infantil === "sim" } } }),
    limpar: () => { setArquivo(null); setNome(""); setDescricao(""); setInfantil(""); },
  });
  return (
    <Card><form className="flex flex-col gap-[var(--space-5)]" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
      <h2 className={titulo}>Novo vídeo</h2>
      <CampoArquivo tipo="VIDEO" arquivo={arquivo} mudar={setArquivo} ocupado={ocupado} />
      <Campo id="yt-titulo" nome="Título" ajuda={`${nome.length} de 100 caracteres`}><Input id="yt-titulo" maxLength={100} value={nome} disabled={ocupado} onChange={(e) => setNome(e.target.value)} /></Campo>
      <Campo id="yt-descricao" nome="Descrição (opcional)"><Textarea id="yt-descricao" rows={5} maxLength={5000} value={descricao} disabled={ocupado} onChange={(e) => setDescricao(e.target.value)} /></Campo>
      <div className="grid gap-[var(--space-4)] sm:grid-cols-2">
        <Campo id="yt-visibilidade" nome="Quem pode ver"><Select id="yt-visibilidade" value={visibilidade} disabled={ocupado} onChange={(e) => setVisibilidade(e.target.value as typeof visibilidade)}><option value="public">Todos</option><option value="unlisted">Só quem tem o link</option><option value="private">Só você</option></Select></Campo>
        <Campo id="yt-infantil" nome="Feito para crianças?" ajuda="O YouTube exige essa informação em todo vídeo."><Select id="yt-infantil" value={infantil} disabled={ocupado} onChange={(e) => setInfantil(e.target.value)}><option value="">Selecione</option><option value="nao">Não</option><option value="sim">Sim</option></Select></Campo>
      </div>
      {rodape}
    </form></Card>
  );
}

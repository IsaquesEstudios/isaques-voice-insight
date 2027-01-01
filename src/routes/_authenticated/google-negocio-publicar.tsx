import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Campo, PaginaRedeGoogle, rotulo, titulo, useConexaoGoogle } from "@/components/redes-google/pagina";
import { CampoArquivo, ListaPublicacoes, useEnviarPublicacao } from "@/components/redes-google/publicacao";
import { Button, Card, Input, Select, Textarea } from "@/design-system/the-cozy-codex-533835";
import { BOTOES, NOMES_TIPO_NEGOCIO, normalizarNegocio, type TipoBotao, type TipoNegocio } from "@/lib/publicacoes-google";

export const Route = createFileRoute("/_authenticated/google-negocio-publicar")({
  head: () => ({ meta: [
    { title: "Publicações do Google Meu Negócio — Omniasyn" }, { name: "description", content: "Publique novidades, ofertas e eventos no perfil da empresa." },
    { property: "og:title", content: "Publicações do Google Meu Negócio — Omniasyn" }, { property: "og:description", content: "Publique novidades, ofertas e eventos no perfil da empresa." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: PublicarNegocioPage,
});

function PublicarNegocioPage() { return <PaginaRedeGoogle servico="google_negocio" nome="Publicações"><Formulario /><ListaPublicacoes servico="google_negocio" /></PaginaRedeGoogle>; }

const VAZIO = { texto: "", titulo: "", inicio: "", fim: "", botao: "" as "" | TipoBotao, link: "", cupom: "", linkOferta: "", termos: "" };
function Formulario() {
  const { conta } = useConexaoGoogle("google_negocio");
  const [tipo, setTipo] = useState<TipoNegocio>("NOVIDADE"), [arquivo, setArquivo] = useState<File | null>(null), [f, setF] = useState(VAZIO);
  const { ocupado, rodape, enviar } = useEnviarPublicacao({
    servico: "google_negocio", contaId: conta?.id, arquivo, conferir: normalizarNegocio,
    montar: (midias, agendadoPara) => ({ tipo, legenda: f.texto, midias, agendadoPara, opcoes: { negocio: {
      ...(tipo === "NOVIDADE" ? {} : { evento: { titulo: f.titulo, inicio: f.inicio, fim: f.fim } }),
      ...(tipo === "OFERTA" ? { oferta: { cupom: f.cupom, url: f.linkOferta, termos: f.termos } } : f.botao ? { botao: { tipo: f.botao, url: f.link } } : {}),
    } } }),
    limpar: () => { setArquivo(null); setF(VAZIO); },
  });
  const campo = (nome: keyof typeof VAZIO) => ({ id: `gn-${nome}`, value: f[nome], disabled: ocupado, onChange: (e: { target: { value: string } }) => setF((a) => ({ ...a, [nome]: e.target.value })) });
  return (
    <Card><form className="flex flex-col gap-[var(--space-5)]" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
      <h2 className={titulo}>Nova publicação</h2>
      <div className="flex flex-col gap-[var(--space-2)]">
        <span className={rotulo} id="gn-tipo">Tipo</span>
        <div role="group" aria-labelledby="gn-tipo" className="flex flex-wrap gap-[var(--space-2)]">{(Object.keys(NOMES_TIPO_NEGOCIO) as TipoNegocio[]).map((t) => <Button key={t} type="button" size="sm" variant={tipo === t ? "primary" : "outline"} aria-pressed={tipo === t} disabled={ocupado} onClick={() => setTipo(t)}>{NOMES_TIPO_NEGOCIO[t]}</Button>)}</div>
      </div>
      {tipo !== "NOVIDADE" ? <>
        <Campo id="gn-titulo" nome={tipo === "OFERTA" ? "Título da oferta" : "Título do evento"} ajuda={`${f.titulo.length} de 58 caracteres`}><Input maxLength={58} {...campo("titulo")} /></Campo>
        <div className="grid gap-[var(--space-4)] sm:grid-cols-2"><Campo id="gn-inicio" nome="Início"><Input type="datetime-local" {...campo("inicio")} /></Campo><Campo id="gn-fim" nome="Fim"><Input type="datetime-local" {...campo("fim")} /></Campo></div>
      </> : null}
      <Campo id="gn-texto" nome="Texto" ajuda={`${f.texto.length} de 1.500 caracteres`}><Textarea rows={5} maxLength={1500} {...campo("texto")} /></Campo>
      <CampoArquivo tipo="IMAGE" arquivo={arquivo} mudar={setArquivo} ocupado={ocupado} />
      {tipo === "OFERTA" ? <>
        <div className="grid gap-[var(--space-4)] sm:grid-cols-2"><Campo id="gn-cupom" nome="Cupom (opcional)"><Input maxLength={58} {...campo("cupom")} /></Campo><Campo id="gn-linkOferta" nome="Link da oferta (opcional)"><Input type="url" placeholder="https://" {...campo("linkOferta")} /></Campo></div>
        <Campo id="gn-termos" nome="Condições (opcional)"><Textarea rows={2} maxLength={5000} {...campo("termos")} /></Campo>
      </> : <div className="grid gap-[var(--space-4)] sm:grid-cols-2">
        <Campo id="gn-botao" nome="Botão (opcional)"><Select {...campo("botao")}><option value="">Sem botão</option>{Object.entries(BOTOES).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}</Select></Campo>
        {f.botao && f.botao !== "CALL" ? <Campo id="gn-link" nome="Link do botão"><Input type="url" placeholder="https://" {...campo("link")} /></Campo> : null}
      </div>}
      {rodape}
    </form></Card>
  );
}

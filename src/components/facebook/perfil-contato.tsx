import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, ExternalLink, RefreshCw, X } from "lucide-react";
import { Alert, Avatar, Badge, Button, Card } from "@/design-system/the-cozy-codex-533835";
import { perfilContatoFacebook } from "@/lib/facebook-direct.functions";
import type { ConexaoFacebook } from "@/lib/facebook-conexao";
import { useIsMobile } from "@/hooks/use-mobile";

const numero = (n: number) => new Intl.NumberFormat("pt-BR").format(n);
const linkSeguro = (url?: string) => { try { const u = new URL(url ?? ""); return ["https:", "http:"].includes(u.protocol) ? u.href : null; } catch { return null; } };

export function PerfilContatoDirect({ contato, conexao, fechar }: { contato: { clienteId: string; nome: string } | null; conexao: ConexaoFacebook | null; fechar: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const mobile = useIsMobile();
  const consultar = useServerFn(perfilContatoFacebook);
  const queryClient = useQueryClient();
  const [atualizando, setAtualizando] = useState(false);
  const [erroAtualizar, setErroAtualizar] = useState<string | null>(null);
  const consulta = useQuery({ queryKey: ["facebook-perfil-contato-resumo", conexao?.fbId, contato?.clienteId],
    enabled: Boolean(contato?.clienteId && conexao), staleTime: 0,
    queryFn: () => {
      if (!contato?.clienteId || !conexao) throw new Error("Contato indisponível.");
      return consultar({ data: { ...conexao, psid: contato.clienteId, force_refresh: false } });
    },
  });
  useEffect(() => {
    setErroAtualizar(null);
    if (contato && !dialog.current?.open) dialog.current?.showModal();
    if (!contato) dialog.current?.close();
  }, [contato]);
  const p = consulta.data;
  const atualizar = async () => {
    if (!contato?.clienteId || !conexao) return;
    setAtualizando(true); setErroAtualizar(null);
    try {
      const dados = await consultar({ data: { ...conexao, psid: contato.clienteId, force_refresh: true } });
      queryClient.setQueryData(["facebook-perfil-contato-resumo", conexao.fbId, contato.clienteId], dados);
    } catch (error) { setErroAtualizar(error instanceof Error ? error.message : "Não foi possível atualizar o perfil."); }
    finally { setAtualizando(false); }
  };
  return <dialog ref={dialog} className={`facebook-direct-dialog facebook-contact-panel ${mobile ? "is-mobile" : ""}`} onCancel={fechar} onClose={fechar} aria-labelledby="perfil-contato-titulo">
    <div className="facebook-direct-dialog-heading">
      <h2 id="perfil-contato-titulo">Perfil do contato</h2>
      <Button variant="ghost" size="icon" aria-label="Fechar perfil" title="Fechar perfil" onClick={fechar}><X /></Button>
    </div>
    {erroAtualizar ? <Alert variant="destructive">{erroAtualizar}</Alert> : null}
    {consulta.isPending ? <div role="status" aria-busy="true" className="facebook-contact-loading"><Avatar size="lg">…</Avatar><p>Carregando perfil…</p><div className="facebook-contact-skeleton" /><div className="facebook-contact-skeleton" /></div>
      : consulta.isError ? <div role="alert"><Alert variant="destructive">{consulta.error instanceof Error ? consulta.error.message : "Não foi possível carregar o perfil."}</Alert><Button variant="outline" onClick={() => consulta.refetch()}>Tentar novamente</Button></div>
      : p?.status === "unavailable" ? <div role="status"><p>A Meta não disponibilizou o perfil deste contato.</p><Button variant="outline" disabled={atualizando} onClick={atualizar}><RefreshCw />Tentar novamente</Button></div>
      : p ? <div className="facebook-contact-content">
        <div className="facebook-contact-identity">
          <Avatar size="lg">{p.profile_pic ? <img src={p.profile_pic} alt={p.name ?? contato?.nome ?? "Contato"} /> : (p.name ?? contato?.nome ?? "?").slice(0, 2).toUpperCase()}</Avatar>
          <div><h3>{p.name ?? contato?.nome} {p.is_verified_user ? <BadgeCheck role="img" aria-label="Perfil verificado" /> : null}</h3>
            {p.username ? <a href={`https://www.facebook.com/${encodeURIComponent(p.username)}`} target="_blank" rel="noopener noreferrer">@{p.username} <ExternalLink aria-hidden="true" /></a> : null}</div>
          <Button variant="ghost" size="icon" aria-label="Atualizar perfil" title="Atualizar perfil" disabled={consulta.isFetching || atualizando} onClick={atualizar}><RefreshCw /></Button>
        </div>
        <div className="facebook-contact-badges">{typeof p.is_user_follow_business === "boolean" ? <Badge variant={p.is_user_follow_business ? "success" : "neutral"}>{p.is_user_follow_business ? "Te segue" : "Não te segue"}</Badge> : null}{typeof p.is_business_follow_user === "boolean" ? <Badge>{p.is_business_follow_user ? "Você segue" : "Você não segue"}</Badge> : null}</div>
        <div className="facebook-contact-metrics">{[{ label: "Seguidores", valor: p.follower_count }, { label: "Seguindo", valor: p.follows_count }, { label: "Publicações", valor: p.media_count }].map(({ label, valor }) => typeof valor === "number" && Number.isFinite(valor) && valor >= 0 ? <Card key={label}><div className="facebook-contact-metric"><strong>{numero(valor)}</strong><span>{label}</span></div></Card> : null)}</div>
        {p.biography ? <p className="facebook-contact-bio">{p.biography}</p> : null}
        {linkSeguro(p.website) ? <a href={linkSeguro(p.website) ?? ""} target="_blank" rel="noopener noreferrer">{p.website} <ExternalLink aria-hidden="true" /></a> : null}
        {p.username ? <a className="facebook-contact-open" href={`https://www.facebook.com/${encodeURIComponent(p.username)}/`} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />Abrir no Facebook</a> : null}
      </div> : null}
  </dialog>;
}
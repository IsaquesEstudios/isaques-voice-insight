import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, ExternalLink, Heart, MessageCircle, RefreshCw, X } from "lucide-react";
import { Alert, Avatar, Badge, Button, Card } from "@/design-system/the-cozy-codex-533835";
import { perfilContatoInstagram } from "@/lib/instagram-direct.functions";
import type { ConexaoInstagram } from "@/lib/instagram-conexao";
import { useIsMobile } from "@/hooks/use-mobile";

const numero = (n?: number | null) => n == null ? "—" : new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(n);
const linkSeguro = (url?: string) => { try { const u = new URL(url ?? ""); return ["https:", "http:"].includes(u.protocol) ? u.href : null; } catch { return null; } };

export function PerfilContatoDirect({ contato, conexao, fechar }: { contato: { clienteId: string; nome: string } | null; conexao: ConexaoInstagram | null; fechar: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const mobile = useIsMobile();
  const consultar = useServerFn(perfilContatoInstagram);
  const queryClient = useQueryClient();
  const [atualizando, setAtualizando] = useState(false);
  const [erroAtualizar, setErroAtualizar] = useState<string | null>(null);
  const consulta = useQuery({ queryKey: ["instagram-perfil-contato", conexao?.igId, contato?.clienteId],
    enabled: Boolean(contato?.clienteId && conexao), staleTime: 0,
    queryFn: () => {
      if (!contato?.clienteId || !conexao) throw new Error("Contato indisponível.");
      return consultar({ data: { ...conexao, igsid: contato.clienteId, force_refresh: false } });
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
      const dados = await consultar({ data: { ...conexao, igsid: contato.clienteId, force_refresh: true } });
      queryClient.setQueryData(["instagram-perfil-contato", conexao.igId, contato.clienteId], dados);
    } catch (error) { setErroAtualizar(error instanceof Error ? error.message : "Não foi possível atualizar o perfil."); }
    finally { setAtualizando(false); }
  };
  return <dialog ref={dialog} className={`instagram-direct-dialog instagram-contact-panel ${mobile ? "is-mobile" : ""}`} onCancel={fechar} onClose={fechar} aria-labelledby="perfil-contato-titulo">
    <div className="instagram-direct-dialog-heading">
      <h2 id="perfil-contato-titulo">Perfil do contato</h2>
      <Button variant="ghost" size="icon" aria-label="Fechar perfil" title="Fechar perfil" onClick={fechar}><X /></Button>
    </div>
    {erroAtualizar ? <Alert variant="destructive">{erroAtualizar}</Alert> : null}
    {consulta.isPending ? <div role="status" aria-busy="true" className="instagram-contact-loading"><Avatar size="lg">…</Avatar><p>Carregando perfil…</p><div className="instagram-contact-skeleton" /><div className="instagram-contact-skeleton" /></div>
      : consulta.isError ? <div role="alert"><Alert variant="destructive">{consulta.error instanceof Error ? consulta.error.message : "Não foi possível carregar o perfil."}</Alert><Button variant="outline" onClick={() => consulta.refetch()}>Tentar novamente</Button></div>
      : p?.status === "unavailable" ? <p role="status">Perfil indisponível.</p>
      : p ? <div className="instagram-contact-content">
        <div className="instagram-contact-identity">
          <Avatar size="lg">{p.profile_pic ? <img src={p.profile_pic} alt={p.name ?? contato?.nome ?? "Contato"} /> : (p.name ?? contato?.nome ?? "?").slice(0, 2).toUpperCase()}</Avatar>
          <div><h3>{p.name ?? contato?.nome} {p.is_verified_user ? <BadgeCheck aria-label="Verificado" /> : null}</h3>
            {p.username ? <a href={`https://instagram.com/${encodeURIComponent(p.username)}`} target="_blank" rel="noopener noreferrer">@{p.username} <ExternalLink aria-hidden="true" /></a> : null}</div>
          <Button variant="ghost" size="icon" aria-label="Atualizar perfil" title="Atualizar perfil" disabled={consulta.isFetching || atualizando} onClick={atualizar}><RefreshCw /></Button>
        </div>
        <div className="instagram-contact-badges">{p.is_user_follow_business ? <Badge variant="success">Te segue</Badge> : null}{p.is_business_follow_user ? <Badge>Você segue</Badge> : null}</div>
        {p.is_professional ? <>
          {p.biography ? <p className="instagram-contact-bio">{p.biography}</p> : null}
          {linkSeguro(p.website) ? <a href={linkSeguro(p.website) ?? ""} target="_blank" rel="noopener noreferrer">{p.website}</a> : null}
          <div className="instagram-contact-metrics">{[["Seguidores", p.follower_count], ["Seguindo", p.follows_count], ["Posts", p.media_count]].map(([label, valor]) => <Card key={String(label)}><div className="instagram-contact-metric"><strong>{numero(typeof valor === "number" ? valor : null)}</strong><span>{label}</span></div></Card>)}</div>
          <Card><div className="instagram-contact-engagement"><span>Taxa de engajamento</span><strong>{p.metricas?.engagement_rate == null ? "—" : `${p.metricas.engagement_rate.toLocaleString("pt-BR", { minimumFractionDigits: 1 })}%`}</strong>
            {p.metricas?.nivel ? <Badge variant={p.metricas.nivel === "alto" ? "success" : p.metricas.nivel === "médio" ? "warning" : "neutral"}>{p.metricas.nivel}</Badge> : null}</div></Card>
          <dl className="instagram-contact-stats"><div><dt>Média de curtidas</dt><dd>{numero(p.metricas?.avg_likes)}</dd></div><div><dt>Média de comentários</dt><dd>{numero(p.metricas?.avg_comments)}</dd></div><div><dt>Posts por semana</dt><dd>{numero(p.metricas?.posts_per_week)}</dd></div></dl>
          <p>Formato que mais performa: <strong>{p.metricas?.best_format === "IMAGE" ? "Foto" : p.metricas?.best_format === "VIDEO" ? "Vídeo/Reel" : p.metricas?.best_format === "CAROUSEL_ALBUM" ? "Carrossel" : "—"}</strong></p>
          {p.metricas?.likes_hidden ? <Alert variant="warning">Curtidas ocultas — engajamento calculado só com comentários</Alert> : null}
          <div className="instagram-contact-posts">{(p.posts ?? []).map((post, i) => linkSeguro(post.permalink) ? <a key={post.id ?? i} href={linkSeguro(post.permalink) ?? ""} target="_blank" rel="noopener noreferrer" aria-label={post.caption ?? "Abrir publicação"}>
            {linkSeguro(post.thumbnail_url ?? post.media_url) ? <img src={linkSeguro(post.thumbnail_url ?? post.media_url) ?? ""} alt={post.caption ?? "Publicação"} loading="lazy" /> : <span>Publicação</span>}
            <span className="instagram-contact-post-count"><Heart aria-hidden="true" />{numero(post.like_count)}<MessageCircle aria-hidden="true" />{numero(post.comments_count)}</span>
          </a> : null)}</div>
        </> : <><p>Seguidores: {numero(p.follower_count)}</p><Alert>Conta pessoal — métricas detalhadas indisponíveis.</Alert></>}
      </div> : null}
  </dialog>;
}
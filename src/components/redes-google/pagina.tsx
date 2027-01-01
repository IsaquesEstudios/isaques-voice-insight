import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link, useRouterState } from "@tanstack/react-router";
import { Store, Youtube } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/shell";
import { RedesSociaisFaixa } from "@/components/whatsapp/whatsapp-navegacao";
import { Alert, Button } from "@/design-system/the-cozy-codex-533835";
import { statusRedeGoogle } from "@/lib/redes-google.functions";
import { NOMES_SERVICO, PAGINA_CONFIGURACOES, type ServicoGoogle } from "@/lib/redes-google-regras";

export const rotulo = "text-[length:var(--text-sm)] font-[number:var(--weight-medium)] text-foreground";
export const dica = "text-[length:var(--text-xs)] text-muted-foreground";
export const apoio = "text-[length:var(--text-sm)] text-muted-foreground";
export const titulo = "font-[number:var(--weight-semibold)] text-foreground";
export const mensagem = (e: unknown, padrao: string) => (e instanceof Error && e.message ? e.message : padrao);

const PAGINAS = {
  youtube: [["Métricas", "/youtube-metricas"], ["Comentários", "/youtube-comentarios"], ["Publicações", "/youtube-publicar"], ["Configurações", "/youtube-configuracoes"]],
  google_negocio: [["Métricas", "/google-negocio-metricas"], ["Avaliações", "/google-negocio-avaliacoes"], ["Publicações", "/google-negocio-publicar"], ["Configurações", "/google-negocio-configuracoes"]],
} as const;

export function useConexaoGoogle(servico: ServicoGoogle) {
  const buscar = useServerFn(statusRedeGoogle);
  const consulta = useQuery({ queryKey: ["rede-google", servico], queryFn: () => buscar({ data: { servico } }), staleTime: 60_000 });
  return { consulta, conta: consulta.data?.conta ?? null };
}

/** Cabeçalho, atalhos e aviso de conexão. O conteúdo só aparece com uma conta escolhida, menos em Configurações. */
export function PaginaRedeGoogle({ servico, nome, children }: { servico: ServicoGoogle; nome: string; children: ReactNode }) {
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const { consulta, conta } = useConexaoGoogle(servico);
  const Icone = servico === "youtube" ? Youtube : Store;
  const configuracoes = PAGINA_CONFIGURACOES[servico], emConfiguracoes = pathname === configuracoes;
  return (
    <DashboardShell>
      <div className="flex flex-col gap-[var(--space-6)]">
        <RedesSociaisFaixa navegacao={
          <nav aria-label={`Páginas do ${NOMES_SERVICO[servico]}`} className="redes-sociais-paginas">
            {PAGINAS[servico].map(([texto, url]) => <Link key={url} to={url} preload="intent" aria-current={pathname === url ? "page" : undefined}
              className={`ds-button ds-button--sm ds-button--${pathname === url ? "primary" : "outline"}`}>{texto}</Link>)}
          </nav>
        }>
          <div>
            <h1 className="flex items-center gap-[var(--space-3)] text-[length:var(--text-2xl)] font-[number:var(--weight-bold)] text-foreground"><Icone className="h-[var(--space-6)] w-[var(--space-6)] shrink-0" aria-hidden="true" />{nome}</h1>
            <p className={`mt-[var(--space-1)] ${apoio}`}>{NOMES_SERVICO[servico]}{conta ? ` · ${conta.nome}` : ""}</p>
          </div>
        </RedesSociaisFaixa>
        {emConfiguracoes || conta ? children
          : consulta.isPending ? <p className={apoio} role="status">Consultando a conexão…</p>
          : consulta.isError || consulta.data?.aviso ? <FalhaCarregar texto={consulta.data?.aviso ?? mensagem(consulta.error, "Não foi possível consultar a conexão.")} tentar={() => void consulta.refetch()} />
          : <Alert variant="warning"><span>{consulta.data?.conectado ? "Escolha a empresa para continuar." : `Conecte o ${NOMES_SERVICO[servico]} para usar esta página.`} <Link to={configuracoes} className="font-[number:var(--weight-semibold)] underline">Ir para Configurações</Link></span></Alert>}
      </div>
    </DashboardShell>
  );
}

export function FalhaCarregar({ texto, tentar }: { texto: string; tentar: () => void }) {
  return <Alert variant="destructive"><div className="flex flex-wrap items-center gap-[var(--space-3)]"><span>{texto}</span><Button type="button" size="sm" variant="outline" onClick={tentar}>Tentar de novo</Button></div></Alert>;
}

export function Campo({ id, nome, ajuda, children }: { id: string; nome: string; ajuda?: ReactNode; children: ReactNode }) {
  return <div className="flex min-w-0 flex-col gap-[var(--space-2)]"><label htmlFor={id} className={rotulo}>{nome}</label>{children}{ajuda ? <p className={dica}>{ajuda}</p> : null}</div>;
}

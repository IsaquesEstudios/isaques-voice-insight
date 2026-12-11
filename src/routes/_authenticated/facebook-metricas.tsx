import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Users, Heart, Facebook } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/shell";
import { FacebookNavegacao } from "@/components/facebook/facebook-navegacao";
import { RedesSociaisFaixa } from "@/components/whatsapp/whatsapp-navegacao";
import { useFacebook, SeletorContaFacebook } from "@/lib/facebook-conexao";
import { metricasFacebook } from "@/lib/facebook.functions";
import { Alert, Avatar, Card } from "@/design-system/the-cozy-codex-533835";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
export const Route = createFileRoute("/_authenticated/facebook-metricas")({
  head: () => ({ meta: [
    { title: "Métricas do Facebook — Omniasyn" }, { name: "description", content: "Acompanhe seguidores, curtidas e interações das Páginas do Facebook na Omniasyn." },
    { property: "og:title", content: "Métricas do Facebook — Omniasyn" }, { property: "og:description", content: "Métricas reais das Páginas do Facebook conectadas à Omniasyn." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }), component: Metricas,
});
function Metricas() {
  const fb = useFacebook(), carregar = useServerFn(metricasFacebook);
  const consulta = useQuery({ queryKey: ["facebook-metricas", fb.conexao?.fbId], enabled: Boolean(fb.conexao), staleTime: 60000,
    queryFn: () => { if (!fb.conexao) throw new Error("Facebook não conectado."); return carregar({ data: fb.conexao }); } });
  const m = consulta.data;
  const numero = (n: number | null | undefined) => n == null ? "—" : n.toLocaleString("pt-BR");
  return <DashboardShell><div className="flex flex-col gap-[var(--space-6)]">
    <RedesSociaisFaixa navegacao={<FacebookNavegacao />}><div className="redes-sociais-identidade"><h1 className="flex items-center gap-[var(--space-3)] text-[length:var(--text-2xl)] font-[number:var(--weight-bold)]"><Facebook aria-hidden="true" className="shrink-0" />Métricas do Facebook</h1><SeletorContaFacebook ig={fb} /></div></RedesSociaisFaixa>
    {!fb.verificando && !fb.conexao ? <Alert variant="warning">Conecte sua Página do Facebook para consultar as métricas. <Link to="/facebook-configuracoes" className="underline">Ir para Configurações</Link></Alert> : null}
    {fb.aviso || consulta.isError || m?.aviso ? <Alert variant="warning">{fb.aviso ?? m?.aviso ?? "Não foi possível carregar as métricas. Tente novamente."}</Alert> : null}
    <div className="grid gap-[var(--space-4)] sm:grid-cols-2">{[{ nome: "Seguidores", valor: m?.seguidores, Icone: Users }, { nome: "Curtidas da Página", valor: m?.curtidas, Icone: Heart }].map(({nome, valor, Icone}) => <Card key={nome}><div className="flex items-center gap-[var(--space-4)]"><Avatar size="lg"><Icone aria-hidden="true" /></Avatar><div><p className="text-[length:var(--text-sm)] text-muted-foreground">{nome}</p><p className="text-[length:var(--text-2xl)] font-[number:var(--weight-bold)]">{numero(valor)}</p></div></div></Card>)}</div>
    <section><h2 className="mb-[var(--space-3)] font-[number:var(--weight-semibold)]">Publicações recentes</h2><Table><TableHeader><TableRow><TableHead>Publicação</TableHead><TableHead>Reações</TableHead><TableHead>Comentários</TableHead></TableRow></TableHeader><TableBody>{m?.posts.map((p) => <TableRow key={p.id}><TableCell>{p.titulo}</TableCell><TableCell>{numero(p.reacoes)}</TableCell><TableCell>{numero(p.comentarios)}</TableCell></TableRow>)}{!m?.posts.length ? <TableRow><TableCell colSpan={3}>{fb.verificando || fb.conexao && consulta.isPending ? "Carregando publicações…" : "Nenhuma publicação disponível."}</TableCell></TableRow> : null}</TableBody></Table></section>
  </div></DashboardShell>;
}

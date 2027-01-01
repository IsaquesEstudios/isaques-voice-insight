import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { ConexaoGoogleCard } from "@/components/redes-google/conexao";
import { apoio, Campo, FalhaCarregar, mensagem, PaginaRedeGoogle, titulo, useConexaoGoogle } from "@/components/redes-google/pagina";
import { WhatsappIcon } from "@/components/whatsapp/whatsapp-navegacao";
import { Button, Card, Input } from "@/design-system/the-cozy-codex-533835";
import { buscarLinkAvaliacao } from "@/lib/google-negocio.functions";

export const Route = createFileRoute("/_authenticated/google-negocio-configuracoes")({
  head: () => ({ meta: [
    { title: "Configurações do Google Meu Negócio — Omniasyn" }, { name: "description", content: "Conecte a empresa e compartilhe o link de avaliação." },
    { property: "og:title", content: "Configurações do Google Meu Negócio — Omniasyn" }, { property: "og:description", content: "Conecte a empresa e compartilhe o link de avaliação." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: ConfiguracoesNegocioPage,
});

function ConfiguracoesNegocioPage() {
  const { conta } = useConexaoGoogle("google_negocio");
  return <PaginaRedeGoogle servico="google_negocio" nome="Configurações"><ConexaoGoogleCard servico="google_negocio" />{conta ? <LinkAvaliacao contaId={conta.id} /> : null}</PaginaRedeGoogle>;
}

function LinkAvaliacao({ contaId }: { contaId: string }) {
  const buscar = useServerFn(buscarLinkAvaliacao);
  const consulta = useQuery({ queryKey: ["dados-google_negocio", "link", contaId], queryFn: () => buscar(), retry: false });
  const url = consulta.data?.url;
  const copiar = () => navigator.clipboard.writeText(url ?? "").then(() => toast.success("Link copiado."), () => toast.error("Não foi possível copiar. Selecione o link e copie."));
  return (
    <Card><div className="flex flex-col gap-[var(--space-4)]">
      <div><h2 className={titulo}>Link de avaliação</h2><p className={apoio}>Abre direto a tela de avaliar a empresa. Envie a todos os clientes: o Google não permite pedir só a quem ficou satisfeito.</p></div>
      {consulta.isError ? <FalhaCarregar texto={mensagem(consulta.error, "Não foi possível buscar o link.")} tentar={() => void consulta.refetch()} />
        : consulta.isPending ? <p className={apoio} role="status">Buscando o link…</p>
        : url ? <>
          <Campo id="link-avaliacao" nome="Link"><Input id="link-avaliacao" readOnly value={url} onFocus={(e) => e.target.select()} /></Campo>
          <div className="flex flex-wrap gap-[var(--space-2)]"><Button type="button" variant="outline" onClick={() => void copiar()}><Copy aria-hidden="true" /> Copiar link</Button>
            <a className="ds-button ds-button--outline ds-button--md" target="_blank" rel="noreferrer" href={`https://api.whatsapp.com/send?text=${encodeURIComponent(consulta.data.mensagem)}`}><WhatsappIcon className="h-4 w-4" /> Enviar pelo WhatsApp</a></div>
        </> : <p className={apoio}>O Google ainda não criou o link desta empresa. Ele aparece depois que o perfil é verificado.</p>}
    </div></Card>
  );
}

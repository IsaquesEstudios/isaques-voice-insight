import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Alert, Badge, Button, Card, Input, Select } from "@/design-system/the-cozy-codex-533835";
import "./marketing-page.css";
import { MarketingConnection } from "./marketing-connection";

const paginas = [
  { to: "/meta-metricas", titulo: "Métricas de anúncios", descricao: "Acompanhe investimento e resultados das campanhas em um só lugar." },
  { to: "/meta-origem", titulo: "Origem dos leads", descricao: "Entenda qual anúncio trouxe cada conversa e dê contexto ao atendimento." },
  { to: "/meta-publicos", titulo: "Públicos e remarketing", descricao: "Organize públicos por etapa do atendimento, com controle sobre o compartilhamento de dados." },
  { to: "/meta-campanhas", titulo: "Gestão de anúncios", descricao: "Consulte campanhas e prepare alterações com confirmação antes de aplicar." },
] as const;
export type PaginaMarketing = "metricas" | "origem" | "publicos" | "campanhas";
const indices: Record<PaginaMarketing, number> = { metricas: 0, origem: 1, publicos: 2, campanhas: 3 };

export function MarketingPage({ pagina, contaId = "", onContaChange = () => {} }: { pagina: PaginaMarketing; contaId?: string; onContaChange?: (id: string) => void }) {
  const atual = paginas[indices[pagina]]!;
  const [guia, setGuia] = useState(false);
  return <div className="meta-marketing">
    <header className="meta-marketing-header">
      <div><p className="meta-marketing-kicker">Meta Ads · Em breve</p><h1>{atual.titulo}</h1><p>{atual.descricao}</p></div>
      <Badge variant="warning">Integração pendente</Badge>
    </header>
    <nav aria-label="Páginas de anúncios Meta" className="meta-marketing-nav">
      {paginas.map((p) => <Link key={p.to} to={p.to} aria-current={p.to === atual.to ? "page" : undefined}>{p.titulo}</Link>)}
    </nav>
    <Alert variant="warning">Integração em preparação para aprovação. Login, consultas e pausa de campanhas usam a Meta após a ativação. Não há dados fictícios. Atribuição de leads, criação de públicos e alterações de orçamento ainda não estão implementadas.</Alert>
    <MarketingConnection pagina={pagina} contaId={contaId} onContaChange={onContaChange} />
    <section className="meta-marketing-connection" aria-labelledby="meta-conexao">
      <div><h2 id="meta-conexao">Conta de anúncios</h2><p>A conexão de anúncios será independente das conexões atuais de mensagens.</p></div>
      <Button variant="outline" onClick={() => setGuia(!guia)} aria-expanded={guia}>Preparação para aprovação</Button>
    </section>
    {guia && <section className="meta-marketing-guide" aria-labelledby="guia-meta">
      <h2 id="guia-meta">Antes de gravar</h2>
      <ol><li>Definir o aplicativo Meta que fará a autorização das contas de anúncios.</li><li>Configurar e testar o login com uma conta que tenha acesso aos ativos necessários.</li><li>Demonstrar consultas reais para ads_read e operações reais para ads_management, conforme as permissões solicitadas.</li><li>Mostrar o login completo e cada recurso solicitado. Em interface em português, incluir legendas explicativas para a análise.</li><li>Disponibilizar à equipe de análise instruções de acesso e um ambiente em que consiga reproduzir o fluxo.</li></ol>
      <p>Uma tela pronta ou uma alteração simulada não comprova o uso de uma permissão.</p>
      <a href="https://developers.facebook.com/docs/app-review/submission-guide/screen-recordings/" target="_blank" rel="noopener noreferrer">Orientações oficiais da Meta para gravação</a>
    </section>}

    {pagina === "metricas" && <>
      <div className="meta-marketing-grid">
        {["Investimento", "Impressões", "Cliques no destino", "Resultados da Meta"].map((nome) => <Card key={nome}><div className="meta-marketing-stack"><h3>{nome}</h3><strong className="meta-marketing-value">—</strong><p>Aguardando consulta autorizada</p></div></Card>)}
      </div>
      <section><h2>Do anúncio ao atendimento</h2><p>O cruzamento com leads qualificados e reuniões depende de uma origem identificável. Ausência de atribuição não será apresentada como zero.</p>
        <div className="meta-marketing-grid">{["Conversas atribuídas", "Leads qualificados", "Reuniões atribuídas"].map((nome) => <Card key={nome}><div className="meta-marketing-stack"><h3>{nome}</h3><strong className="meta-marketing-value">—</strong><p>Vínculo entre anúncio e atendimento pendente</p></div></Card>)}</div>
      </section><section className="meta-marketing-empty"><h2>Desempenho por campanha</h2><p>A tabela de dados reais está na seção de conexão acima. Os indicadores consolidados e o vínculo com atendimentos ainda estão em preparação.</p></section>
    </>}
    {pagina === "origem" && <>
      <section><h2>Anúncio de origem na conversa</h2><p>Quando o canal disponibilizar a referência do anúncio, será possível buscar sua campanha e disponibilizar o contexto ao assistente.</p></section>
      <div className="meta-marketing-grid">{[
        ["Referência recebida", "Identificador enviado pelo canal ao iniciar uma conversa a partir de um anúncio."],
        ["Campanha e anúncio", "Nome da campanha, conjunto e criativo, quando autorizados e disponíveis."],
        ["Contexto para a IA", "Oferta de origem para orientar a resposta sem inventar informações ausentes."],
      ].map(([titulo, texto]) => <Card key={titulo}><div className="meta-marketing-stack"><h3>{titulo}</h3><p>{texto}</p><Badge>Em breve</Badge></div></Card>)}</div>
      <section className="meta-marketing-empty"><h2>Conversas com origem identificada</h2><p>O recebimento das referências e a consulta dos anúncios ainda precisam ser integrados. Conversas sem referência permanecerão sem atribuição.</p></section>
    </>}
    {pagina === "publicos" && <>
      <section><h2>Públicos por etapa do atendimento</h2><p>Planejamento de remarketing e exclusões, sujeito à elegibilidade e aos termos da Meta.</p></section>
      <div className="meta-marketing-grid">{[
        ["Em negociação", "Leads que continuam avaliando a oferta."], ["Reunião agendada", "Contatos que avançaram para o agendamento."], ["Clientes convertidos", "Público que pode ser usado para exclusão ou novas ações, quando elegível."],
      ].map(([titulo, texto]) => <Card key={titulo}><div className="meta-marketing-stack"><h3>{titulo}</h3><p>{texto}</p><Badge>Não sincronizado</Badge></div></Card>)}</div>
      <section className="meta-marketing-form"><h2>Criar público</h2><label htmlFor="publico-nome">Nome do público<Input id="publico-nome" disabled placeholder="Criação de público em preparação" /></label>
        <label htmlFor="publico-etapa">Etapa do atendimento<Select id="publico-etapa" disabled><option>Seleção de etapa ainda não implementada</option></Select></label>
        <Alert>Não há envio de contatos nesta etapa. O compartilhamento precisará de autorização explícita, base legal adequada e respeito às restrições de dados da Meta.</Alert><Button disabled>Criar público na Meta</Button>
      </section>
    </>}
    {pagina === "campanhas" && <>
      <section><h2>Campanhas da conta</h2><p>Consulta de status, objetivo e orçamento. Ativar campanhas ou aumentar orçamento pode gerar gastos e exigirá confirmação.</p></section>
      <section className="meta-marketing-empty"><h3>Controle de orçamento em preparação</h3><p>A lista real aparece na seção de conexão. A pausa está disponível para o titular com permissão de gestão; ativação e alteração de orçamento ainda não estão implementadas.</p></section>
      <div className="meta-marketing-grid">{[
        ["Ativar e pausar", "Conferir o estado atual, confirmar a alteração e verificar o resultado na Meta."],
        ["Alterar orçamento", "Identificar onde está o orçamento, mostrar a moeda e confirmar o novo valor antes de aplicar."],
        ["Automações de proteção", "Regras futuras para desconexão de canais e capacidade de atendimento; ainda não executam ações."],
      ].map(([titulo, texto]) => <Card key={titulo}><div className="meta-marketing-stack"><h3>{titulo}</h3><p>{texto}</p><Badge>Em breve</Badge></div></Card>)}</div>
    </>}
    <footer className="meta-marketing-footer">Em breve · Somente a pausa confirmada altera uma campanha real. Não há ativação, envio de contatos ou aumento de orçamento.</footer>
  </div>;
}

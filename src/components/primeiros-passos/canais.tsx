import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";

import { ApiKeysSection } from "@/components/api-keys-section";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert, Select } from "@/design-system/the-cozy-codex-533835";
import { BarraConexaoFacebook, useFacebook } from "@/lib/facebook-conexao";
import { configuracaoIaDirect as configuracaoFacebook, salvarIaDirect as salvarFacebook } from "@/lib/facebook-direct.functions";
import { BarraConexaoInstagram, useInstagram } from "@/lib/instagram-conexao";
import { configuracaoIaDirect as configuracaoInstagram, salvarIaDirect as salvarInstagram } from "@/lib/instagram-direct.functions";
import { canaisProntos, canalSemAtendente } from "@/lib/primeiros-passos";
import { bindWhatsappNumberAgent } from "@/lib/whatsapp-ai.functions";
import { listarNumerosWhatsapp } from "@/lib/whatsapp.functions";

type Agente = { id: string; name: string };

/** Situação das três redes, lida das mesmas consultas usadas nas páginas de cada uma. */
export function useCanais() {
  const ig = useInstagram();
  const fb = useFacebook();
  const listarNumeros = useServerFn(listarNumerosWhatsapp);
  const configIg = useServerFn(configuracaoInstagram);
  const configFb = useServerFn(configuracaoFacebook);
  const numeros = useQuery({ queryKey: ["whatsapp-numeros"], queryFn: () => listarNumeros() });
  const igConfig = useQuery({ queryKey: ["instagram-direct-config", ig.conexao?.igId], enabled: Boolean(ig.conexao), staleTime: 60_000,
    queryFn: () => { if (!ig.conexao) throw new Error("Instagram não conectado."); return configIg({ data: ig.conexao }); } });
  const fbConfig = useQuery({ queryKey: ["facebook-direct-config", fb.conexao?.fbId], enabled: Boolean(fb.conexao), staleTime: 60_000,
    queryFn: () => { if (!fb.conexao) throw new Error("Facebook não conectado."); return configFb({ data: fb.conexao }); } });
  const situacao = [
    ...(numeros.data ?? []).map((n) => ({ conectado: true, comAtendente: Boolean(n.whatsapp_ai_agent_id) })),
    { conectado: Boolean(ig.conexao), comAtendente: Boolean(igConfig.data?.automatico && igConfig.data.agentId) },
    { conectado: Boolean(fb.conexao), comAtendente: Boolean(fbConfig.data?.automatico && fbConfig.data.agentId) },
  ];
  return { ig, fb, numeros, igConfig, fbConfig, prontos: canaisProntos(situacao), pendente: canalSemAtendente(situacao) };
}

function EscolhaAtendente({ id, rotulo, valor, agentes, ocupado, aoEscolher }: {
  id: string; rotulo: string; valor: string; agentes: Agente[]; ocupado: boolean; aoEscolher: (agentId: string | null) => void;
}) {
  return (
    <div className="flex flex-col gap-(--space-2)">
      <label htmlFor={id} className="text-sm font-medium text-foreground">{rotulo}</label>
      <Select id={id} value={valor} disabled={ocupado} onChange={(e) => aoEscolher(e.target.value || null)}>
        <option value="">Selecione um atendente</option>
        {agentes.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </Select>
      {!agentes.length ? <p className="text-sm text-muted-foreground">Crie o assistente virtual no passo 2 para escolher aqui.</p> : null}
    </div>
  );
}

function Rede({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-(--space-3) border-t border-border pt-(--space-4)">
      <h3 className="text-base font-semibold text-foreground">{titulo}</h3>
      {children}
    </section>
  );
}

export function CanaisDialog({ aberto, aoFechar, canais, agentes, rotas }: {
  aberto: boolean; aoFechar: () => void; canais: ReturnType<typeof useCanais>; agentes: Agente[]; rotas: readonly string[];
}) {
  const queryClient = useQueryClient();
  const vincular = useServerFn(bindWhatsappNumberAgent);
  const salvarIg = useServerFn(salvarInstagram);
  const salvarFb = useServerFn(salvarFacebook);
  const { ig, fb, numeros, igConfig, fbConfig } = canais;
  const erro = (e: Error) => toast.error(e.message);

  const whatsapp = useMutation({
    mutationFn: (input: { numberId: string; agentId: string | null }) => vincular({ data: input }),
    onSuccess: () => { toast.success("Atendente do WhatsApp salvo."); return queryClient.invalidateQueries({ queryKey: ["whatsapp-numeros"] }); },
    onError: erro,
  });
  const instagram = useMutation({
    mutationFn: (agentId: string | null) => {
      if (!ig.conexao) throw new Error("Instagram não conectado.");
      return salvarIg({ data: { ...ig.conexao, automatico: Boolean(agentId), agentId } });
    },
    onSuccess: () => { toast.success("Atendente do Instagram salvo."); return Promise.all([queryClient.invalidateQueries({ queryKey: ["instagram-direct-config"] }), queryClient.invalidateQueries({ queryKey: ["instagram-direct"] })]); },
    onError: erro,
  });
  const facebook = useMutation({
    mutationFn: (agentId: string | null) => {
      if (!fb.conexao) throw new Error("Facebook não conectado.");
      return salvarFb({ data: { ...fb.conexao, automatico: Boolean(agentId), agentId } });
    },
    onSuccess: () => { toast.success("Atendente do Facebook salvo."); return Promise.all([queryClient.invalidateQueries({ queryKey: ["facebook-direct-config"] }), queryClient.invalidateQueries({ queryKey: ["facebook-direct"] })]); },
    onError: erro,
  });
  const lista = numeros.data ?? [];

  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v) aoFechar(); }}>
      <DialogContent className="max-h-screen overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Conecte suas redes</DialogTitle>
          <DialogDescription>Nenhuma rede é obrigatória. Em cada rede conectada, escolha o atendente que vai responder.</DialogDescription>
        </DialogHeader>

        {rotas.includes("/whatsapp-numeros") ? (
          <Rede titulo="WhatsApp">
            {lista.map((n) => (
              <EscolhaAtendente
                key={n.id}
                id={`atendente-whatsapp-${n.id}`}
                rotulo={`Atendente de ${n.nome?.trim() || n.display_phone_number || n.phone_number_id}`}
                valor={n.whatsapp_ai_agent_id ?? ""}
                agentes={agentes}
                ocupado={whatsapp.isPending}
                aoEscolher={(agentId) => whatsapp.mutate({ numberId: n.id, agentId })}
              />
            ))}
            {!lista.length ? <p className="text-sm text-muted-foreground">{numeros.isPending ? "Consultando números…" : "Nenhum número conectado. A conexão é feita pela janela oficial da Meta, na página de números."}</p> : null}
            <div>
              <Button asChild variant="outline" size="sm">
                <Link to="/whatsapp-numeros">{lista.length ? "Gerenciar números" : "Conectar WhatsApp"}</Link>
              </Button>
            </div>
          </Rede>
        ) : null}

        {rotas.includes("/instagram-configuracoes") ? (
          <Rede titulo="Instagram">
            <BarraConexaoInstagram ig={ig} />
            {igConfig.data?.aviso ? <Alert variant="warning">{igConfig.data.aviso}</Alert> : null}
            {ig.conexao ? (
              <EscolhaAtendente id="atendente-instagram-guia" rotulo="Atendente do Instagram" agentes={agentes}
                valor={igConfig.data?.automatico ? igConfig.data.agentId ?? "" : ""}
                ocupado={instagram.isPending || igConfig.isPending} aoEscolher={(agentId) => instagram.mutate(agentId)} />
            ) : null}
          </Rede>
        ) : null}

        {rotas.includes("/facebook-configuracoes") ? (
          <Rede titulo="Facebook">
            <BarraConexaoFacebook ig={fb} />
            {fbConfig.data?.aviso ? <Alert variant="warning">{fbConfig.data.aviso}</Alert> : null}
            {fb.conexao ? (
              <EscolhaAtendente id="atendente-facebook-guia" rotulo="Atendente do Facebook" agentes={agentes}
                valor={fbConfig.data?.automatico ? fbConfig.data.agentId ?? "" : ""}
                ocupado={facebook.isPending || fbConfig.isPending} aoEscolher={(agentId) => facebook.mutate(agentId)} />
            ) : null}
          </Rede>
        ) : null}

        <DialogFooter className="items-center gap-(--space-3)">
          <p role="status" className="text-sm text-muted-foreground">{canais.pendente ? "Escolha o atendente de cada rede conectada para finalizar." : ""}</p>
          <Button onClick={aoFechar} disabled={canais.pendente}>Finalizar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ChavesDialog({ aberto, aoFechar }: { aberto: boolean; aoFechar: () => void }) {
  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v) aoFechar(); }}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Chave da IA</DialogTitle>
          <DialogDescription>O Gemini responde aos seus clientes. O ChatGPT é uma reserva opcional.</DialogDescription>
        </DialogHeader>
        <ApiKeysSection />
        <DialogFooter>
          <Button onClick={aoFechar}>Concluir</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

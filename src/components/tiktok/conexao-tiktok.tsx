import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Music2, LogIn, Unplug } from "lucide-react";
import { Alert, Badge, Button } from "@/design-system/the-cozy-codex-533835";
import { concluirTikTok, desconectarTikTok, iniciarTikTok, statusTikTok } from "@/lib/tiktok.functions";
import "./conexao-tiktok.css";

function aguardarTikTok(popup: Window, state: string, origin: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      window.removeEventListener("message", receive);
      window.clearInterval(poll);
      window.clearTimeout(timeout);
    };
    const receive = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== popup || event.data?.type !== "omniasyn-tiktok-oauth" || event.data?.state !== state) return;
      cleanup();
      if (event.data.success && typeof event.data.code === "string") resolve(event.data.code);
      else reject(new Error("Autorização cancelada ou recusada pelo TikTok."));
    };
    const poll = window.setInterval(() => {
      if (!popup.closed) return;
      cleanup();
      reject(new Error("A janela foi fechada antes de concluir a autorização."));
    }, 1000);
    const timeout = window.setTimeout(() => { cleanup(); popup.close(); reject(new Error("A autorização expirou. Tente novamente.")); }, 10 * 60 * 1000);
    window.addEventListener("message", receive);
  });
}

export function BarraConexaoTikTok({ escopos }: { escopos: { id: string; uso: string }[] }) {
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const start = useServerFn(iniciarTikTok);
  const complete = useServerFn(concluirTikTok);
  const disconnect = useServerFn(desconectarTikTok);
  const getStatus = useServerFn(statusTikTok);
  const queryClient = useQueryClient();
  const { data, error } = useQuery({ queryKey: ["tiktok-conexao"], queryFn: () => getStatus(), retry: false });
  const conectado = data?.connected === true;
  const faltamPermissoes = escopos.some((scope) => !data?.scopes.includes(scope.id));
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["tiktok-conexao"] });

  async function conectar() {
    setAviso(null);
    const popup = window.open("about:blank", "omniasyn-tiktok", "popup,width=600,height=720");
    if (!popup) { setAviso("Permita janelas pop-up para conectar ao TikTok."); return; }
    setOcupado(true);
    try {
      const result = await start({ data: { scopes: escopos.map((scope) => scope.id), origin: window.location.origin } });
      const completion = aguardarTikTok(popup, result.state, result.callbackOrigin);
      popup.location.href = result.url;
      const code = await completion;
      const outcome = await complete({ data: { state: result.state, code } });
      if (!outcome.ok) {
        setAviso(outcome.error);
        return;
      }
      await refresh();
      toast.success("Autorização do TikTok concluída e salva.");
    } catch (cause) {
      popup.close();
      setAviso(cause instanceof Error ? cause.message : "Não foi possível conectar ao TikTok.");
    } finally { setOcupado(false); }
  }

  async function desconectar() {
    setOcupado(true); setAviso(null);
    try { await disconnect(); await refresh(); toast.success("Conta do TikTok desconectada."); }
    catch (cause) { setAviso(cause instanceof Error ? cause.message : "Não foi possível desconectar."); }
    finally { setOcupado(false); }
  }

  return (
    <section className="tiktok-conexao" aria-label="Conexão TikTok">
      <div className="tiktok-conexao-topo">
        <div className="tiktok-conexao-identidade">
          <Music2 aria-hidden="true" />
          <div>
            <p className="tiktok-conexao-titulo">{conectado ? `${data.displayName} conectado` : "Conta do TikTok"}</p>
            <p className="tiktok-conexao-detalhe" role="status">
              {!data ? "Verificando conexão…" : conectado ? data.expired ? "Autorização precisa ser renovada." : "Autorizado pelo TikTok." : "Não conectado."}
            </p>
          </div>
        </div>
        <div className="tiktok-conexao-topo">
          <Button disabled={ocupado} onClick={conectar}><LogIn />{ocupado ? "Aguarde…" : conectado ? faltamPermissoes || data.expired ? "Autorizar permissões" : "Reconectar TikTok" : "Conectar TikTok"}</Button>
          {conectado && <Button variant="outline" disabled={ocupado} onClick={desconectar}><Unplug />Desconectar</Button>}
        </div>
      </div>
      {(aviso || error) && <Alert variant="destructive"><span role="alert">{aviso || "Não foi possível verificar a conexão TikTok."}</span></Alert>}
      {data && !data.configured && <Alert variant="warning">Credenciais TikTok pendentes.</Alert>}
      {data && !data.storageReady && <Alert variant="warning">Configuração do TikTok pendente no banco externo.</Alert>}
      <Alert variant="warning">Os dados e ações abaixo são de demonstração; não representam a conta autorizada.</Alert>
      <div className="tiktok-conexao-permissoes">
        <p className="tiktok-conexao-titulo">Permissões desta página</p>
        <ul>
          {escopos.map((e) => (
            <li key={e.id}>
              <Badge variant={data?.scopes.includes(e.id) ? "success" : "neutral"}>{e.id}</Badge>
              <span className="tiktok-conexao-detalhe">{e.uso}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

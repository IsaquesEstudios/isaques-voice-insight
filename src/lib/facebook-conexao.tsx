import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Facebook } from "lucide-react";
import { toast } from "sonner";
import { Button, Select } from "@/design-system/the-cozy-codex-533835";
import { obterConfigWhatsapp } from "@/lib/whatsapp.functions";
import { conectarFacebook, statusConexaoFacebook, desconectarFacebook } from "@/lib/facebook.functions";

import "@/lib/facebook-conexao.css";


export type ConexaoFacebook = { pageId: string; fbId: string; username: string };
const CHAVE = "omniasyn_facebook";
const CHAVE_CONTA = "omniasyn:facebook-conta";
const ESCOPOS = "pages_show_list,pages_read_engagement,pages_manage_metadata,pages_messaging";

type FBLite = {
  init: (o: Record<string, unknown>) => void;
  login: (cb: (r: { authResponse?: { accessToken?: string } }) => void, o: Record<string, unknown>) => void;
};

function sdk(appId: string) {
  return new Promise<FBLite>((resolve, reject) => {
    const w = window as unknown as { FB?: FBLite; fbAsyncInit?: () => void };
    if (w.FB) {
      w.FB.init({ appId, cookie: true, xfbml: false, version: "v26.0" });
      return resolve(w.FB);
    }
    w.fbAsyncInit = () => {
      if (!w.FB) return;
      w.FB.init({ appId, cookie: true, xfbml: false, version: "v26.0" });
      resolve(w.FB);
    };
    if (!document.getElementById("facebook-jssdk")) {
      const s = document.createElement("script");
      s.id = "facebook-jssdk";
      s.src = "https://connect.facebook.net/pt_BR/sdk.js";
      s.async = true;
      s.onerror = () => reject(new Error("Falha ao carregar a Meta."));
      document.body.appendChild(s);
    }
    setTimeout(() => reject(new Error("Tempo esgotado ao carregar a Meta.")), 15000);
  });
}

export function useFacebook(ativo = true) {
  const queryClient = useQueryClient();
  const [carregando, setCarregando] = useState(false);
  const config = useServerFn(obterConfigWhatsapp);
  const conectarFn = useServerFn(conectarFacebook);
  const statusFn = useServerFn(statusConexaoFacebook);
  const desconectarFn = useServerFn(desconectarFacebook);
  const consulta = useQuery({ queryKey: ["facebook-conexao"], queryFn: () => statusFn(), enabled: ativo, staleTime: 60_000 });
  const contas: ConexaoFacebook[] = consulta.data?.contas ?? [];
  const usuarioId = consulta.data?.usuarioId ?? null;
  const limite = consulta.data?.limite ?? 1;
  // A conta em uso fica guardada neste navegador, por usuário, e é compartilhada entre as telas pelo cache.
  const escolha = useQuery({ queryKey: ["facebook-conta-selecionada", usuarioId], enabled: Boolean(usuarioId), staleTime: Infinity, gcTime: Infinity,
    queryFn: () => localStorage.getItem(`${CHAVE_CONTA}:${usuarioId}`) ?? "" });
  const conexao = contas.find((c) => c.fbId === escolha.data) ?? contas[0] ?? null;

  function selecionar(fbId: string) {
    if (!usuarioId) return;
    localStorage.setItem(`${CHAVE_CONTA}:${usuarioId}`, fbId);
    queryClient.setQueryData(["facebook-conta-selecionada", usuarioId], fbId);
  }

  useEffect(() => {
    // Credenciais antigas do navegador não são mais usadas nem compartilhadas entre contas.
    localStorage.removeItem(CHAVE);
  }, []);

  async function conectar() {
    setCarregando(true);
    try {
      const cfg = await config();
      if (!cfg.appId) throw new Error("A integração com a Meta não está configurada.");
      const FB = await sdk(cfg.appId);
      const accessToken = await new Promise<string>((res, rej) =>
        FB.login((r) => (r.authResponse?.accessToken ? res(r.authResponse.accessToken) : rej(new Error("Login cancelado."))), {
          scope: ESCOPOS,
          return_scopes: true,
          auth_type: "rerequest",
        }),
      );
      const c = await conectarFn({ data: { accessToken } });
      await queryClient.invalidateQueries({ queryKey: ["facebook-conexao"] });
      selecionar(c.fbId);
      toast.success(`Facebook: ${c.username} conectado.`);
      if (c.foraDoPlano) toast.warning("Outras contas liberadas na Meta não foram conectadas porque passam do limite do seu plano.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível conectar.");
    } finally {
      setCarregando(false);
    }
  }

  async function desconectar() {
    setCarregando(true);
    try {
      if (!conexao) return;
      await desconectarFn({ data: { fbId: conexao.fbId } });
      await queryClient.invalidateQueries({ queryKey: ["facebook-conexao"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível desconectar.");
    } finally { setCarregando(false); }
  }

  // "verificando" só na primeira consulta: depois o cache mantém a tela estável enquanto atualiza.
  return { conexao, contas, selecionar, limite, podeAdicionar: contas.length < limite, conectar, desconectar,
    carregando: carregando || consulta.isLoading, verificando: consulta.isPending, usuarioId,
    aviso: consulta.isError ? "Não foi possível consultar sua conexão do Facebook. Tente novamente." : consulta.data?.aviso ?? null };
}

export function BarraConexaoFacebook({ ig }: { ig: ReturnType<typeof useFacebook> }) {
  return (
    <section className="facebook-conexao" aria-label="Conexão do Facebook">
      <div className="facebook-conexao-identidade">
        <Facebook className="facebook-conexao-icone" />
        <div>
          <p className="facebook-conexao-titulo">
            {ig.conexao ? `Página: ${ig.conexao.username}` : ig.carregando ? "Consultando conexão..." : "Facebook não conectado"}
          </p>
          {ig.conexao ? <p className="facebook-conexao-plano">{`${ig.contas.length} página(s) conectada(s)`}</p> : null}
          {ig.aviso ? <p className="facebook-conexao-aviso" role="alert">{ig.aviso}</p> : null}
        </div>
      </div>
      {ig.conexao ? (
        <div className="facebook-conexao-acoes">
          <Button variant="outline" onClick={ig.conectar} disabled={ig.carregando}>Gerenciar páginas</Button>
          <Button variant="outline" onClick={ig.desconectar} disabled={ig.carregando}>Desconectar</Button>
        </div>
      ) : (
        <Button onClick={ig.conectar} disabled={ig.carregando}>
          <Facebook className="facebook-conexao-icone" /> {ig.carregando ? "Conectando..." : "Conectar Facebook"}
        </Button>
      )}
    </section>
  );
}

/** Troca a conta em uso nas telas do Facebook; só aparece quando há mais de uma conectada. */
export function SeletorContaFacebook({ ig }: { ig: Pick<ReturnType<typeof useFacebook>, "contas" | "conexao" | "selecionar"> }) {
  if (ig.contas.length < 2) return null;
  return (
    <div className="facebook-conta-seletor">
      <label htmlFor="conta-facebook" className="facebook-conta-rotulo">Conta do Facebook</label>
      <Select id="conta-facebook" value={ig.conexao?.fbId ?? ""} onChange={(e) => ig.selecionar(e.target.value)}>
        {ig.contas.map((c) => <option key={c.fbId} value={c.fbId}>{c.username}</option>)}
      </Select>
    </div>
  );
}

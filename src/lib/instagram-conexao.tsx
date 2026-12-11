import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Instagram } from "lucide-react";
import { toast } from "sonner";
import { Button, Select } from "@/design-system/the-cozy-codex-533835";
import { conectarInstagram, obterConfigInstagram, statusConexaoInstagram, desconectarInstagram } from "@/lib/instagram.functions";
import { resumoContasPlano } from "@/lib/instagram-contas";
import "@/lib/instagram-conexao.css";
import { ContaExtraButton } from "@/components/conta-extra-button";

export type ConexaoInstagram = { pageId: string; igId: string; username: string };
const CHAVE = "omniasyn_instagram";
const CHAVE_CONTA = "omniasyn:instagram-conta";
const CHAVE_OAUTH = "omniasyn:instagram-oauth";

function ehCelular() {
  return /Android|iPhone|iPad|iPod|Mobile|IEMobile|Opera Mini/i.test(navigator.userAgent)
    || (window.matchMedia("(max-width: 767px)").matches && window.matchMedia("(pointer: coarse)").matches);
}

function montarUrlLoginUnificado(appId: string, configId: string, redirectUri: string, state: string) {
  const params = new URLSearchParams({
    client_id: appId,
    config_id: configId,
    display: "popup",
    override_default_response_type: "true",
    redirect_uri: redirectUri,
    response_type: "code",
    state,
    prompt: "login",
  });
  return `https://www.facebook.com/dialog/oauth?${params.toString()}`;
}

/** Lê e valida o retorno do Login Unificado da Meta após redirecionamento no celular. */
export function lerRetornoOAuthInstagram(): { ok: true; code: string; redirectUri: string } | { ok: false; erro: string } | null {
  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  const erro = params.get("error");
  if (!code && !erro) return null;
  const state = params.get("state");
  window.history.replaceState({}, "", window.location.pathname);
  const salvoBruto = sessionStorage.getItem(CHAVE_OAUTH);
  sessionStorage.removeItem(CHAVE_OAUTH);
  if (erro) return { ok: false, erro: "Login cancelado ou autorização não concluída." };
  try {
    const salvo = salvoBruto ? (JSON.parse(salvoBruto) as { state?: string; redirectUri?: string }) : null;
    if (!salvo?.state || !salvo.redirectUri || salvo.state !== state) {
      return { ok: false, erro: "Sessão de login expirada. Tente conectar novamente." };
    }
    return { ok: true, code: code as string, redirectUri: salvo.redirectUri };
  } catch {
    return { ok: false, erro: "Sessão de login expirada. Tente conectar novamente." };
  }
}

type FBLite = {
  init: (o: Record<string, unknown>) => void;
  login: (cb: (r: { authResponse?: { code?: string } }) => void, o: Record<string, unknown>) => void;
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

export function useInstagram() {
  const queryClient = useQueryClient();
  const [carregando, setCarregando] = useState(false);
  const config = useServerFn(obterConfigInstagram);
  const conectarFn = useServerFn(conectarInstagram);
  const statusFn = useServerFn(statusConexaoInstagram);
  const desconectarFn = useServerFn(desconectarInstagram);
  const consulta = useQuery({ queryKey: ["instagram-conexao"], queryFn: () => statusFn(), staleTime: 60_000 });
  const contas: ConexaoInstagram[] = consulta.data?.contas ?? [];
  const usuarioId = consulta.data?.usuarioId ?? null;
  const limite = consulta.data?.limite ?? 1;
  // A conta em uso fica guardada neste navegador, por usuário, e é compartilhada entre as telas pelo cache.
  const escolha = useQuery({ queryKey: ["instagram-conta-selecionada", usuarioId], enabled: Boolean(usuarioId), staleTime: Infinity, gcTime: Infinity,
    queryFn: () => localStorage.getItem(`${CHAVE_CONTA}:${usuarioId}`) ?? "" });
  const conexao = contas.find((c) => c.igId === escolha.data) ?? contas[0] ?? null;

  function selecionar(igId: string) {
    if (!usuarioId) return;
    localStorage.setItem(`${CHAVE_CONTA}:${usuarioId}`, igId);
    queryClient.setQueryData(["instagram-conta-selecionada", usuarioId], igId);
  }

  useEffect(() => {
    // Credenciais antigas do navegador não são mais usadas nem compartilhadas entre contas.
    localStorage.removeItem(CHAVE);
  }, []);

  async function finalizarConexao(code: string, redirectUri?: string) {
    setCarregando(true);
    try {
      const c = await conectarFn({ data: redirectUri ? { code, redirectUri } : { code } });
      await queryClient.invalidateQueries({ queryKey: ["instagram-conexao"] });
      selecionar(c.igId);
      toast.success(`Instagram @${c.username} conectado.`);
      if (c.foraDoPlano) toast.warning("Outras contas liberadas na Meta não foram conectadas porque passam do limite do seu plano.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível conectar.");
    } finally {
      setCarregando(false);
    }
  }

  async function conectar() {
    setCarregando(true);
    try {
      const cfg = await config();
      if (!cfg.appId || !cfg.configId || !cfg.configurado) throw new Error("A integração com a Meta não está configurada.");
      if (ehCelular()) {
        const state = crypto.randomUUID();
        const redirectUri = `${window.location.origin}/instagram-configuracoes`;
        sessionStorage.setItem(CHAVE_OAUTH, JSON.stringify({ state, redirectUri }));
        // No celular, o SDK da Meta força display=touch e esconde a opção do Instagram; o redirecionamento mantém display=popup.
        window.location.assign(montarUrlLoginUnificado(cfg.appId, cfg.configId, redirectUri, state));
        return;
      }
      const FB = await sdk(cfg.appId);
      const code = await new Promise<string>((res, rej) =>
        FB.login((r) => (r.authResponse?.code ? res(r.authResponse.code) : rej(new Error("Login cancelado ou autorização não concluída."))), {
          config_id: cfg.configId,
          response_type: "code",
          override_default_response_type: true,
          prompt: "login",
        }),
      );
      await finalizarConexao(code);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível conectar.");
      setCarregando(false);
    }
  }

  async function desconectar() {
    setCarregando(true);
    try {
      if (!conexao) return;
      await desconectarFn({ data: { igId: conexao.igId } });
      await queryClient.invalidateQueries({ queryKey: ["instagram-conexao"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível desconectar.");
    } finally { setCarregando(false); }
  }

  // "verificando" só na primeira consulta: depois o cache mantém a tela estável enquanto atualiza.
  return { conexao, contas, selecionar, limite, podeAdicionar: contas.length < limite, conectar, finalizarConexao, desconectar,
    carregando: carregando || consulta.isLoading, verificando: consulta.isPending, usuarioId,
    aviso: consulta.isError ? "Não foi possível consultar sua conexão do Instagram. Tente novamente." : consulta.data?.aviso ?? null };
}

export function BarraConexaoInstagram({ ig }: { ig: ReturnType<typeof useInstagram> }) {
  return (
    <section className="instagram-conexao" aria-label="Conexão do Instagram">
      <div className="instagram-conexao-identidade">
        <Instagram className="instagram-conexao-icone" />
        <div>
          <p className="instagram-conexao-titulo">
            {ig.conexao ? `Conectado como @${ig.conexao.username}` : ig.carregando ? "Consultando conexão..." : "Instagram não conectado"}
          </p>
          {ig.conexao ? <p className="instagram-conexao-plano">{resumoContasPlano(ig.contas.length, ig.limite)}</p> : null}
          {ig.aviso ? <p className="instagram-conexao-aviso" role="alert">{ig.aviso}</p> : null}
        </div>
      </div>
      {ig.conexao ? (
        <div className="instagram-conexao-acoes">
          {ig.podeAdicionar ? <Button variant="outline" onClick={ig.conectar} disabled={ig.carregando}>Conectar outra conta</Button> : <ContaExtraButton canal="instagram">Conectar outra conta (+R$ 50/mês)</ContaExtraButton>}
          <Button variant="outline" onClick={ig.desconectar} disabled={ig.carregando}>Desconectar</Button>
        </div>
      ) : (
        <Button onClick={ig.conectar} disabled={ig.carregando}>
          <Instagram className="instagram-conexao-icone" /> {ig.carregando ? "Conectando..." : "Conectar Instagram"}
        </Button>
      )}
    </section>
  );
}

/** Troca a conta em uso nas telas do Instagram; só aparece quando há mais de uma conectada. */
export function SeletorContaInstagram({ ig }: { ig: Pick<ReturnType<typeof useInstagram>, "contas" | "conexao" | "selecionar"> }) {
  if (ig.contas.length < 2) return null;
  return (
    <div className="instagram-conta-seletor">
      <label htmlFor="conta-instagram" className="instagram-conta-rotulo">Conta do Instagram</label>
      <Select id="conta-instagram" value={ig.conexao?.igId ?? ""} onChange={(e) => ig.selecionar(e.target.value)}>
        {ig.contas.map((c) => <option key={c.igId} value={c.igId}>@{c.username}</option>)}
      </Select>
    </div>
  );
}

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useLocation } from "@tanstack/react-router";
import { Instagram } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/design-system/the-cozy-codex-533835";
import { obterConfigWhatsapp } from "@/lib/whatsapp.functions";
import { conectarInstagram, statusConexaoInstagram, desconectarInstagram } from "@/lib/instagram.functions";
import "@/lib/instagram-conexao.css";

export type ConexaoInstagram = { pageId: string; igId: string; username: string };
const CHAVE = "omniasyn_instagram";
const ESCOPOS =
  "instagram_basic,instagram_manage_messages,instagram_manage_comments,instagram_content_publish,instagram_manage_insights,pages_show_list,pages_read_engagement,pages_manage_metadata,pages_messaging,business_management";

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

export function useInstagram() {
  const queryClient = useQueryClient();
  const [carregando, setCarregando] = useState(false);
  const config = useServerFn(obterConfigWhatsapp);
  const conectarFn = useServerFn(conectarInstagram);
  const statusFn = useServerFn(statusConexaoInstagram);
  const desconectarFn = useServerFn(desconectarInstagram);
  const consulta = useQuery({ queryKey: ["instagram-conexao"], queryFn: () => statusFn(), staleTime: 60_000 });
  const conexao = consulta.data?.conexao ?? null;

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
      queryClient.setQueryData(["instagram-conexao"], { conexao: c, aviso: null });
      await queryClient.invalidateQueries({ queryKey: ["instagram-conexao"] });
      toast.success(`Instagram @${c.username} conectado.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível conectar.");
    } finally {
      setCarregando(false);
    }
  }

  async function desconectar() {
    setCarregando(true);
    try {
      await desconectarFn();
      queryClient.setQueryData(["instagram-conexao"], { conexao: null, aviso: null });
      await queryClient.invalidateQueries({ queryKey: ["instagram-conexao"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível desconectar.");
    } finally { setCarregando(false); }
  }

  return { conexao, conectar, desconectar, carregando: carregando || consulta.isLoading,
    aviso: consulta.isError ? "Não foi possível consultar sua conexão do Instagram. Tente novamente." : consulta.data?.aviso ?? null };
}

export function BarraConexaoInstagram({ ig }: { ig: ReturnType<typeof useInstagram> }) {
  const pathname = useLocation({ select: (location) => location.pathname });
  if (pathname !== "/instagram-metricas") return null;
  return (
    <section className="instagram-conexao" aria-label="Conexão do Instagram">
      <div className="instagram-conexao-identidade">
        <Instagram className="instagram-conexao-icone" />
        <div>
          <p className="instagram-conexao-titulo">
            {ig.conexao ? `Conectado como @${ig.conexao.username}` : ig.carregando ? "Consultando conexão..." : "Instagram não conectado"}
          </p>
          {ig.aviso ? <p className="instagram-conexao-aviso" role="alert">{ig.aviso}</p> : null}
        </div>
      </div>
      {ig.conexao ? (
        <Button variant="outline" onClick={ig.desconectar} disabled={ig.carregando}>Desconectar</Button>
      ) : (
        <Button onClick={ig.conectar} disabled={ig.carregando}>
          <Instagram className="instagram-conexao-icone" /> {ig.carregando ? "Conectando..." : "Conectar Instagram"}
        </Button>
      )}
    </section>
  );
}

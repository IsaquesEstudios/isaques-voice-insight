import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Instagram } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { obterConfigWhatsapp } from "@/lib/whatsapp.functions";
import { conectarInstagram } from "@/lib/instagram.functions";

export type ConexaoInstagram = { token: string; pageId: string; igId: string; username: string };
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
      w.FB!.init({ appId, cookie: true, xfbml: false, version: "v26.0" });
      resolve(w.FB!);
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
  const [conexao, setConexao] = useState<ConexaoInstagram | null>(null);
  const [carregando, setCarregando] = useState(false);
  const config = useServerFn(obterConfigWhatsapp);
  const conectarFn = useServerFn(conectarInstagram);

  useEffect(() => {
    try {
      const v = localStorage.getItem(CHAVE);
      if (v) setConexao(JSON.parse(v));
    } catch {
      /* ignora */
    }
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
      localStorage.setItem(CHAVE, JSON.stringify(c));
      setConexao(c);
      toast.success(`Instagram @${c.username} conectado.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível conectar.");
    } finally {
      setCarregando(false);
    }
  }

  function desconectar() {
    localStorage.removeItem(CHAVE);
    setConexao(null);
  }

  return { conexao, conectar, desconectar, carregando };
}

export function BarraConexaoInstagram({ ig }: { ig: ReturnType<typeof useInstagram> }) {
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="flex items-center gap-3">
        <Instagram className="h-5 w-5 text-primary" />
        <div>
          <p className="font-medium text-foreground">
            {ig.conexao ? `Conectado como @${ig.conexao.username}` : "Instagram não conectado"}
          </p>
          <p className="text-sm text-muted-foreground">
            {ig.conexao ? "Exibindo dados reais da conta." : "Exibindo dados de demonstração."}
          </p>
        </div>
        <Badge variant={ig.conexao ? "default" : "secondary"}>{ig.conexao ? "Dados reais" : "Demonstração"}</Badge>
      </div>
      {ig.conexao ? (
        <Button variant="outline" onClick={ig.desconectar}>Desconectar</Button>
      ) : (
        <Button onClick={ig.conectar} disabled={ig.carregando}>
          <Instagram className="h-4 w-4" /> {ig.carregando ? "Conectando..." : "Conectar Instagram"}
        </Button>
      )}
    </Card>
  );
}

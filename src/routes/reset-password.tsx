import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { KeyRound, Loader2 } from "lucide-react";

import { getSupabaseBrowser } from "@/integrations/supabase/browser";
import { translateError } from "@/lib/error-messages";
import { Button, Input } from "@/design-system/the-cozy-codex-533835";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";

export const Route = createFileRoute("/reset-password")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Redefinir senha — Omniasyn" },
      {
        name: "description",
        content:
          "Defina uma nova senha para acessar o painel de assistentes virtuais e chamadas.",
      },
      { property: "og:title", content: "Redefinir senha — Omniasyn" },
      {
        property: "og:description",
        content: "Defina uma nova senha para acessar sua conta.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPasswordPage,
});

// Deduplicate verification across Auth-triggered route remounts. Never persist the token.
let validacaoAtual: { fragmento: string; promessa: Promise<string> } | null = null;

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [usuarioConvite, setUsuarioConvite] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabaseBrowser();
    let mounted = true;
    const fragmento = window.location.hash;
    const params = new URLSearchParams(fragmento.slice(1));
    const type = params.get("type");
    const token = params.get("token_hash");
    const validar = async () => {
      if (type !== "invite" && type !== "recovery") throw new Error("Link inválido.");
      if (token) {
        const { error } = await supabase.auth.verifyOtp({ token_hash: token, type });
        if (error) throw error;
      } else {
        const accessToken = params.get("access_token");
        const refreshToken = params.get("refresh_token");
        if (!accessToken || !refreshToken) throw new Error("Link inválido.");
        const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
        if (error) throw error;
      }
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) throw new Error("Link inválido ou expirado.");
      return data.user.id;
    };
    if (validacaoAtual?.fragmento !== fragmento) validacaoAtual = { fragmento, promessa: validar() };
    void validacaoAtual.promessa.then((id) => {
      if (mounted) { setUsuarioConvite(id); setReady(true); }
    }, () => {
      if (mounted) { setInvalid(true); setReady(true); }
    });
    return () => { mounted = false; };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (invalid) return;
    if (password !== confirm) {
      toast.error("As senhas não conferem.");
      return;
    }
    setLoading(true);
    try {
      const supabase = getSupabaseBrowser();
      const { data: usuario, error: erroUsuario } = await supabase.auth.getUser();
      if (erroUsuario || !usuarioConvite || usuario.user?.id !== usuarioConvite) throw new Error("A sessão do convite expirou. Solicite um novo link.");
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      validacaoAtual = null;
      window.history.replaceState(null, "", window.location.pathname);
      toast.success("Senha atualizada com sucesso!");
      navigate({ to: "/dashboard", replace: true });
    } catch (err) {
      toast.error(translateError(err, "Não foi possível atualizar a senha."));
    } finally {
      setLoading(false);
    }
  }

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (invalid) return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <p role="alert">Link inválido ou expirado. Solicite um novo convite ao administrador ou use “Esqueci minha senha” na entrada.</p>
    </div>
  );

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-primary/15 text-primary shadow-glow">
            <KeyRound className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-foreground">
            Definir nova senha
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Escolha uma senha forte e exclusiva.
          </p>
        </div>

        <Card className="border-border bg-card/40 backdrop-blur-2xl">
          <CardContent className="p-6">
            <form className="space-y-4" onSubmit={handleSubmit}>
              <div className="space-y-1.5">
                <Label htmlFor="new-password" className="text-xs text-muted-foreground">
                  Nova senha
                </Label>
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirm-password" className="text-xs text-muted-foreground">
                  Confirmar senha
                </Label>
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={loading} className="w-full">
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                Salvar nova senha
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

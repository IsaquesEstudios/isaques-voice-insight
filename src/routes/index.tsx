import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { translateError } from "@/lib/error-messages";
import { oauthReturnPath } from "@/lib/oauth-return-path";
import { useEffect, useRef, useState } from "react";
import { Alert as SecurityAlert } from "@/design-system/the-cozy-codex-533835";
import { AlertTriangle, CheckCircle2, Eye, EyeOff, Loader2, MailCheck, X } from "lucide-react";

import { getSupabaseBrowser } from "@/integrations/supabase/browser";
import { BrandLogo } from "@/components/brand-logo";
import { useCapturarRef } from "@/components/referral-capture";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";

import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";

export const Route = createFileRoute("/")({
  // A sessão vive no localStorage do navegador — sem SSR evitamos mismatch de hidratação.
  ssr: false,
  // Volta para a autorização de um aplicativo (ex.: Claude) depois do login.
  validateSearch: (s: Record<string, unknown>): { next?: string } => (typeof s["next"] === "string" ? { next: s["next"] } : {}),
  head: () => ({
    meta: [
      { title: "Entrar — Omniasyn" },
      {
        name: "description",
        content:
          "Acesse sua conta para gerenciar assistentes virtuais, números e chamadas.",
      },
      { property: "og:title", content: "Entrar — Omniasyn" },
      { property: "og:description", content: "Entre ou crie sua conta no Omniasyn com verificação de segurança." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LoginHomePage,
});

// A chave do site é pública. A validação do token acontece na autenticação externa.
const TURNSTILE_SITE_KEY = "0x4AAAAAAF6ekOY6acrczNdm";
type TurnstileApi = {
  render: (container: HTMLElement, options: {
    sitekey: string;
    size: "flexible";
    theme: "auto";
    callback: (token: string) => void;
    "expired-callback": () => void;
    "error-callback": () => void;
  }) => string;
  remove: (id: string) => void;
};

function AuthSecurityCheck({ onToken, onError }: {
  onToken: (token: string) => void;
  onError: (message: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let disposed = false;
    let widgetId: string | undefined;
    const api = () => (window as Window & { turnstile?: TurnstileApi }).turnstile;
    onToken("");
    onError("");
    const failed = () => {
      if (disposed) return;
      onToken("");
      onError("Não foi possível concluir a verificação de segurança. Recarregue a página e tente novamente.");
    };
    const mount = () => {
      const turnstile = api();
      if (disposed || !container.current || !turnstile || widgetId !== undefined) return;
      try {
        widgetId = turnstile.render(container.current, {
          sitekey: TURNSTILE_SITE_KEY,
          size: "flexible",
          theme: "auto",
          callback: (token) => { if (!disposed) { onError(""); onToken(token); } },
          "expired-callback": () => { if (!disposed) onToken(""); },
          "error-callback": failed,
        });
      } catch { failed(); }
    };
    let script = document.querySelector<HTMLScriptElement>("script[data-omniasyn-turnstile]");
    const isNew = !script;
    if (!script) {
      script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.dataset.omniasynTurnstile = "true";
    }
    script.addEventListener("load", mount);
    script.addEventListener("error", failed);
    if (isNew) document.head.appendChild(script);
    mount();
    const timeout = window.setTimeout(() => { if (!api()) failed(); }, 20000);
    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      script?.removeEventListener("load", mount);
      script?.removeEventListener("error", failed);
      if (widgetId !== undefined) api()?.remove(widgetId);
    };
  }, [onToken, onError]);
  return <div ref={container} aria-label="Verificação de segurança" />;
}

function LoginHomePage() {
  const navigate = useNavigate();
  const retorno = oauthReturnPath(Route.useSearch().next);
  const entrar = () => {
    if (retorno !== "/") window.location.assign(retorno);
    else navigate({ to: "/dashboard", replace: true });
  };
  useCapturarRef();
  const [tab, setTabState] = useState<"signin" | "signup">("signin");
  const [mode, setMode] = useState<"auth" | "forgot" | "confirm-email">("auth");
  const [pendingEmail, setPendingEmail] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [fullName, setFullName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaError, setCaptchaError] = useState("");
  const [captchaAttempt, setCaptchaAttempt] = useState(0);
  const [sent, setSent] = useState(false);
  const [alert, setAlert] = useState<
    { type: "error" | "success"; message: string } | null
  >(null);

  const setTab = (value: "signin" | "signup") => {
    setTabState(value);
    setConfirmPassword("");
    setAlert(null);
  };

  // Usuário já autenticado → mandar para o dashboard.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = getSupabaseBrowser();
        const { data } = await supabase.auth.getUser();
        if (cancelled) return;
        if (data.user) {
          entrar();
          return;
        }
      } catch (e) {
        console.error("auth check failed", e);
      }
      if (!cancelled) setChecking(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captchaToken) return;
    setAlert(null);
    setLoading(true);
    try {
      const supabase = getSupabaseBrowser();
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
        captchaToken,
      });
      if (error) throw error;
      setSent(true);
      setAlert({
        type: "success",
        message:
          "Se este e-mail estiver cadastrado, você receberá um link de recuperação na caixa de entrada.",
      });
    } catch (err) {
      setAlert({
        type: "error",
        message: translateError(err, "Falha ao enviar o e-mail de recuperação"),
      });
    } finally {
      setLoading(false);
      setCaptchaToken("");
      setCaptchaAttempt((value) => value + 1);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captchaToken) return;
    setAlert(null);

    if (tab === "signup" && password !== confirmPassword) {
      setAlert({
        type: "error",
        message:
          "As senhas não coincidem. Digite a mesma senha nos dois campos.",
      });
      return;
    }

    setLoading(true);
    const supabase = getSupabaseBrowser();
    try {
      if (tab === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
          options: { captchaToken },
        });
        if (error) throw error;
        setAlert({ type: "success", message: "Bem-vindo de volta!" });
        entrar();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: retorno !== "/" ? new URL(retorno, window.location.origin).href : window.location.origin,
            captchaToken,
            data: {
              full_name: fullName.trim(),
              company: company.trim(),
            },
          },
        });
        if (error) throw error;
        if (data.session) {
          setAlert({ type: "success", message: "Conta criada!" });
          entrar();
        } else {
          setPendingEmail(email);
          setConfirmPassword("");
          setResendCooldown(60);
          setMode("confirm-email");
          setAlert(null);
        }
      }
    } catch (err) {
      const e = err as { status?: number; message?: string; code?: string };
      const raw = String(e?.message ?? "");
      const interno =
        (typeof e?.status === "number" && e.status >= 500) ||
        /database error|unexpected_failure|internal/i.test(raw);
      const credenciais =
        e?.code === "invalid_credentials" || /invalid login credentials/i.test(raw);
      setAlert({
        type: "error",
        message: interno
          ? "Erro interno no servidor de autenticação. Não é problema no seu e-mail ou senha — tente novamente em alguns minutos ou fale com o suporte."
          : credenciais
            ? "E-mail ou senha incorretos."
            : translateError(err, "Não foi possível concluir. Verifique os dados e tente novamente."),
      });
    } finally {
      setLoading(false);
      setCaptchaToken("");
      setCaptchaAttempt((value) => value + 1);
    }
  };

  // Contagem regressiva para reenviar o e-mail de confirmação.
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = setInterval(() => {
      setResendCooldown((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [resendCooldown]);

  const handleResendConfirmation = async () => {
    if (resendCooldown > 0 || !captchaToken) return;
    setAlert(null);
    setLoading(true);
    try {
      const supabase = getSupabaseBrowser();
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: pendingEmail,
        options: { emailRedirectTo: window.location.origin, captchaToken },
      });
      if (error) throw error;
      setResendCooldown(60);
      setAlert({
        type: "success",
        message: "E-mail de confirmação reenviado. Verifique a caixa de entrada e o spam.",
      });
    } catch (err) {
      setAlert({
        type: "error",
        message: translateError(err, "Falha ao reenviar o e-mail de confirmação"),
      });
    } finally {
      setLoading(false);
      setCaptchaToken("");
      setCaptchaAttempt((value) => value + 1);
    }
  };

  const handleAlreadyConfirmed = () => {
    setMode("auth");
    setTabState("signin");
    setEmail(pendingEmail);
    setAlert({ type: "success", message: "Confirme a verificação de segurança e entre para continuar a configuração." });
  };



  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const securityCheck = (
    <>
      <AuthSecurityCheck
        key={`${mode}-${tab}-${captchaAttempt}`}
        onToken={setCaptchaToken}
        onError={setCaptchaError}
      />
      {captchaError && <SecurityAlert variant="destructive" role="alert">{captchaError}</SecurityAlert>}
    </>
  );

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <BrandLogo className="h-9" />
          <p className="mt-2 text-sm text-muted-foreground">
            AI Voice — acesso à plataforma
          </p>
        </div>


        <Card className="border-border bg-card/40 backdrop-blur-2xl">
          <CardContent className="p-6">
            {alert && (
              <div
                role="alert"
                aria-live="assertive"
                className={`mb-5 flex items-start gap-2 rounded-lg border p-3 text-xs ${
                  alert.type === "error"
                    ? "border-destructive/40 bg-destructive/10 text-destructive"
                    : "border-success/40 bg-success/10 text-foreground"
                }`}
              >
                {alert.type === "error" ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                )}
                <p className="flex-1 leading-relaxed whitespace-pre-line">
                  {alert.message}
                </p>
                <button
                  type="button"
                  aria-label="Fechar alerta"
                  onClick={() => setAlert(null)}
                  className="shrink-0 opacity-70 transition hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            {mode === "confirm-email" ? (
              <div className="text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
                  <MailCheck className="h-6 w-6 text-primary" />
                </div>
                <h2 className="mt-4 text-sm font-semibold text-foreground">
                  Confirme seu e-mail
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  Enviamos um link de confirmação para{" "}
                  <span className="font-medium text-foreground">{pendingEmail}</span>.
                  Clique no link para ativar sua conta — verifique também a pasta de spam.
                </p>
                <div className="mt-6 space-y-2">
                  {securityCheck}
                  <Button
                    type="button"
                    disabled={loading}
                    onClick={handleAlreadyConfirmed}
                    className="w-full gap-2 shadow-glow"
                  >
                    {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                    Já confirmei — continuar configurando
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={loading || resendCooldown > 0 || !captchaToken}
                    onClick={handleResendConfirmation}
                    className="w-full"
                  >
                    {resendCooldown > 0
                      ? `Reenviar e-mail em ${resendCooldown}s`
                      : "Reenviar e-mail de confirmação"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full text-xs text-muted-foreground"
                    onClick={() => {
                      setMode("auth");
                      setTabState("signin");
                      setEmail(pendingEmail);
                      setAlert(null);
                    }}
                  >
                    Voltar ao login
                  </Button>
                </div>
              </div>
            ) : mode === "forgot" ? (
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Esqueci minha senha
                </h2>
                <p className="mb-4 mt-1 text-xs text-muted-foreground">
                  Informe seu e-mail. Se existir uma conta cadastrada, você
                  receberá na caixa de entrada um link para criar uma nova senha.
                </p>
                <form className="space-y-4" onSubmit={handleForgot}>
                  <div className="space-y-1.5">
                    <Label htmlFor="forgot-email" className="text-xs text-muted-foreground">
                      E-mail
                    </Label>
                    <Input
                      id="forgot-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="bg-background/50"
                    />
                  </div>
                  {sent && (
                    <p className="rounded-lg border border-border/60 bg-background/40 p-3 text-xs text-muted-foreground">
                      E-mail enviado. Verifique também a pasta de spam — o link
                      expira em alguns minutos.
                    </p>
                  )}
                  {securityCheck}
                  <Button type="submit" disabled={loading || !captchaToken} className="w-full gap-2 shadow-glow">
                    {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                    Enviar link de recuperação
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full text-xs text-muted-foreground"
                    onClick={() => {
                      setMode("auth");
                      setSent(false);
                    }}
                  >
                    Voltar para o login
                  </Button>
                </form>
              </div>
            ) : (
            <Tabs value={tab} onValueChange={(v) => setTab(v as "signin" | "signup")}>
              <TabsList className="grid w-full grid-cols-2 bg-background/40">
                <TabsTrigger value="signin">Entrar</TabsTrigger>
                <TabsTrigger value="signup">Criar conta</TabsTrigger>
              </TabsList>

              <TabsContent value="signin" className="mt-6">
                <p className="mb-4 text-xs text-muted-foreground">
                  Use seu e-mail e senha para acessar.
                </p>
              </TabsContent>
              <TabsContent value="signup" className="mt-6">
                <p className="mb-4 text-xs text-muted-foreground">
                  Crie sua conta para gerenciar assistentes e números.
                </p>
              </TabsContent>

              <form className="space-y-4" onSubmit={handleSubmit}>
                {tab === "signup" ? (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="full-name" className="text-xs text-muted-foreground">
                        Nome completo
                      </Label>
                      <Input
                        id="full-name"
                        autoComplete="name"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="bg-background/50"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="company" className="text-xs text-muted-foreground">
                        Empresa <span className="opacity-70">(opcional)</span>
                      </Label>
                      <Input
                        id="company"
                        autoComplete="organization"
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        className="bg-background/50"
                      />
                    </div>
                  </>
                ) : null}
                <div className="space-y-1.5">
                  <Label htmlFor="email" className="text-xs text-muted-foreground">
                    E-mail
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="bg-background/50"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="password" className="text-xs text-muted-foreground">
                    Senha
                  </Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete={
                        tab === "signin" ? "current-password" : "new-password"
                      }
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="bg-background/50 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                      className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
                {tab === "signup" && (
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="confirm-password"
                      className="text-xs text-muted-foreground"
                    >
                      Confirmar senha
                    </Label>
                    <div className="relative">
                      <Input
                        id="confirm-password"
                        type={showConfirmPassword ? "text" : "password"}
                        autoComplete="new-password"
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="bg-background/50 pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        aria-label={
                          showConfirmPassword ? "Ocultar senha" : "Mostrar senha"
                        }
                        className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground hover:text-foreground"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {securityCheck}
                <Button
                  type="submit"
                  disabled={loading || !captchaToken}
                  className="w-full gap-2 shadow-glow"
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  {tab === "signin" ? "Entrar" : "Criar conta"}
                </Button>
                {tab === "signin" && (
                  <button
                    type="button"
                    onClick={() => setMode("forgot")}
                    className="w-full text-center text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                  >
                    Esqueci minha senha
                  </button>
                )}
              </form>
            </Tabs>
            )}
          </CardContent>
        </Card>


        <p className="text-center text-xs text-muted-foreground">
          Área restrita — acesso somente para clientes autenticados.
        </p>
      </div>
    </div>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  Mail,
  Send,
  ShieldCheck,
  Plug,
  Info,
  Loader2,
  Check,
  Sparkles,
} from "lucide-react";

import { DashboardShell } from "@/components/dashboard/shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export const Route = createFileRoute("/_authenticated/emails")({
  head: () => ({
    meta: [
      { title: "E-mails — Omniasyn" },
      {
        name: "description",
        content:
          "Configure remetente, cotas, notificações e a conexão do seu próprio e-mail na Omniasyn.",
      },
      { property: "og:title", content: "E-mails — Omniasyn" },
      {
        property: "og:description",
        content: "Remetente, cotas, notificações e conexão de e-mail da sua conta.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: EmailsPage,
});

function EmailsPage() {
  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">E-mails</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Controle quem envia, o que é enviado e quantos e-mails saem por dia.
            </p>
          </div>
          <Badge variant="outline" className="gap-1.5 border-border bg-foreground/[0.04] py-1">
            <Mail className="h-3.5 w-3.5" />
            Disparos automáticos desligados
          </Badge>
        </div>

        <Alert className="border-border bg-primary/[0.06] backdrop-blur-xl">
          <Info className="h-4 w-4" />
          <AlertTitle>O domínio de envio ainda não está conectado</AlertTitle>
          <AlertDescription>
            Enquanto o domínio da Omniasyn não for verificado, nenhum e-mail automático sai. As
            preferências salvas aqui passam a valer assim que o envio for ativado.
          </AlertDescription>
        </Alert>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <div className="space-y-6">
            <RemetenteSection />
            <CotasSection />
            <TransparenciaSection />
          </div>
          <div className="space-y-6">
            <NotificacoesSection />
            <SmtpSection />
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}

/* ---------------------------------- Remetente --------------------------------- */

function RemetenteSection() {
  return (
    <Card className="border-border bg-card/20 backdrop-blur-2xl">
      <CardHeader className="flex flex-row items-center gap-2">
        <Send className="h-4 w-4 text-primary" />
        <CardTitle className="text-base font-semibold">Remetente</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-xl border border-border bg-foreground/[0.04] p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-foreground">omniasyn.com</p>
              <p className="text-[11px] text-muted-foreground">
                Domínio usado para sair os e-mails automáticos da conta.
              </p>
            </div>
            <Badge variant="outline" className="border-border text-muted-foreground">
              Aguardando verificação
            </Badge>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
            Os registros de autenticação (DKIM/SPF) ainda não foram publicados no DNS do domínio.
            Depois de publicados, a verificação costuma levar de 5 a 15 minutos.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs" htmlFor="remetente-nome">
              Nome de exibição
            </Label>
            <Input
              id="remetente-nome"
              defaultValue="Omniasyn"
              className="border-border bg-background/40 backdrop-blur-xl"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs" htmlFor="remetente-resposta">
              E-mail de resposta
            </Label>
            <Input
              id="remetente-resposta"
              type="email"
              defaultValue="contato@omniasyn.com"
              className="border-border bg-background/40 backdrop-blur-xl"
            />
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Quem responde usa este endereço: o nome acima aparece na caixa de entrada de quem recebe.
        </p>
        <div className="flex justify-end">
          <Button
            disabled
            className="gap-2 shadow-glow"
            title="Liberação disponível após a verificação do domínio"
          >
            <Check className="h-4 w-4" />
            Salvar remetente
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------ Cotas ----------------------------------- */

const COTAS = [
  {
    titulo: "Plano atual",
    limite: "5 e-mails por dia",
    detalhe:
      "Envios automáticos com a assinatura da Omniasyn no rodapé, para que quem receba saiba de onde veio a mensagem.",
    destaque: false as const,
  },
  {
    titulo: "E-mail personalizado",
    limite: "100 e-mails por dia",
    detalhe:
      "Lembretes de reunião, e-mails livres e campanhas com o seu remetente. Adiciona R$ 39/mês à sua assinatura.",
    destaque: true as const,
  },
];

function CotasSection() {
  return (
    <Card className="border-border bg-card/20 backdrop-blur-2xl">
      <CardHeader className="flex flex-row items-center gap-2">
        <Sparkles className="h-4 w-4 text-primary" />
        <CardTitle className="text-base font-semibold">Cotas de envio</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {COTAS.map((c) => (
          <div
            key={c.titulo}
            className="rounded-xl border border-border bg-foreground/[0.04] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-foreground">{c.titulo}</p>
              <Badge
                variant={c.destaque ? "default" : "outline"}
                className={
                  c.destaque
                    ? "shadow-glow"
                    : "border-border text-muted-foreground"
                }
              >
                {c.limite}
              </Badge>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">{c.detalhe}</p>
          </div>
        ))}
        <p className="text-[11px] text-muted-foreground">
          Os envios param automaticamente ao atingir o limite do dia e voltam à meia-noite.
        </p>
        <div className="flex justify-end">
          <Button variant="outline" asChild className="border-border bg-background/40">
            <Link to="/cobranca">Assinar e-mail personalizado</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/* -------------------------------- Transparência ------------------------------- */

function TransparenciaSection() {
  return (
    <Card className="border-border bg-card/20 backdrop-blur-2xl">
      <CardHeader className="flex flex-row items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-primary" />
        <CardTitle className="text-base font-semibold">
          Identificação de quem envia
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Todo e-mail disparado pela plataforma traz um rodapé fixo indicando que a mensagem foi
          enviada pela Omniasyn, com a razão do contato e um link para não receber mais.
        </p>
        <div className="rounded-xl border border-dashed border-border bg-background/40 p-4 text-center backdrop-blur-xl">
          <p className="text-xs font-semibold text-foreground">
            Enviado por Omniasyn em nome de {"{sua empresa}"}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Você está recebendo este e-mail porque entrou em contato com {"{sua empresa}"}.
          </p>
          <p className="mt-2 text-[11px] text-primary underline underline-offset-2">
            Não quero mais receber estes e-mails
          </p>
        </div>
        <p className="text-[11px] text-muted-foreground">
          O rodapé não pode ser removido nos envios pelo plano atual; é ele que protege você e a
          sua marca perante o destinatário.
        </p>
      </CardContent>
    </Card>
  );
}

/* -------------------------------- Notificações -------------------------------- */

type Preferencia = { id: string; label: string; desc: string; on: boolean };

const PREFERENCIAS_INICIAIS: Preferencia[] = [
  {
    id: "lead",
    label: "Lead qualificado",
    desc: "Avisa quando um lead atinge pontuação igual ou maior que 8.",
    on: true,
  },
  {
    id: "numero",
    label: "Número em risco de spam",
    desc: "Alerta quando a saúde do número de WhatsApp cai.",
    on: true,
  },
  {
    id: "resumo",
    label: "Resumo diário",
    desc: "Boletim com atendimentos, leads e reuniões do dia anterior.",
    on: false,
  },
  {
    id: "webhook",
    label: "Falha em webhook",
    desc: "Avisa após três falhas seguidas na entrega.",
    on: true,
  },
];

function NotificacoesSection() {
  const [preferencias, setPreferencias] = useState<Preferencia[]>(PREFERENCIAS_INICIAIS);

  return (
    <Card className="border-border bg-card/20 backdrop-blur-2xl">
      <CardHeader className="flex flex-row items-center gap-2">
        <Mail className="h-4 w-4 text-primary" />
        <CardTitle className="text-base font-semibold">Avisos por e-mail</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {preferencias.map((p) => (
          <div
            key={p.id}
            className="flex items-center justify-between gap-3 rounded-xl border border-border bg-foreground/[0.04] p-3 backdrop-blur-xl"
          >
            <div>
              <p className="text-sm font-medium text-foreground">{p.label}</p>
              <p className="text-[11px] text-muted-foreground">{p.desc}</p>
            </div>
            <Switch
              checked={p.on}
              onCheckedChange={(v) =>
                setPreferencias((atual) =>
                  atual.map((item) => (item.id === p.id ? { ...item, on: v } : item)),
                )
              }
              aria-label={p.label}
            />
          </div>
        ))}
        <p className="text-[11px] text-muted-foreground">
          Estes avisos usam a sua cota diária de envios.
        </p>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------ SMTP ------------------------------------ */

function SmtpSection() {
  return (
    <Card className="border-border bg-card/20 backdrop-blur-2xl">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Plug className="h-4 w-4 text-primary" />
          <CardTitle className="text-base font-semibold">Conectar o seu e-mail</CardTitle>
        </div>
        <Badge variant="outline" className="border-border text-muted-foreground">
          Em breve
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Em vez de enviar pelo domínio da Omniasyn, você pode conectar a sua própria conta (Gmail,
          Outlook ou a hospedagem do seu site). Os disparos saem com o seu endereço e a sua
          reputação, sem depender da verificação do nosso domínio.
        </p>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs" htmlFor="smtp-host">
              Servidor (SMTP)
            </Label>
            <Input
              id="smtp-host"
              disabled
              placeholder="smtp.exemplo.com.br"
              className="border-border bg-background/40 backdrop-blur-xl"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs" htmlFor="smtp-porta">
              Porta
            </Label>
            <Input
              id="smtp-porta"
              disabled
              placeholder="465 ou 587"
              className="border-border bg-background/40 backdrop-blur-xl"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs" htmlFor="smtp-usuario">
              Usuário
            </Label>
            <Input
              id="smtp-usuario"
              disabled
              placeholder="voce@suaempresa.com.br"
              className="border-border bg-background/40 backdrop-blur-xl"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs" htmlFor="smtp-senha">
              Senha de aplicativo
            </Label>
            <Input
              id="smtp-senha"
              type="password"
              disabled
              placeholder="••••••••••••"
              className="border-border bg-background/40 backdrop-blur-xl"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <Button disabled variant="outline" className="gap-2 border-border bg-background/40">
            <Loader2 className="h-4 w-4 animate-spin" />
            Testar conexão
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

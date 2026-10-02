import { createFileRoute, redirect } from "@tanstack/react-router";

// A configuração dos atendentes de IA foi unificada em "Assistentes Virtuais".
export const Route = createFileRoute("/_authenticated/whatsapp-assistentes")({
  beforeLoad: () => {
    throw redirect({ to: "/assistentes", search: { aba: "whatsapp" } });
  },
});

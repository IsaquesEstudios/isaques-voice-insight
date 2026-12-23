import { createFileRoute } from "@tanstack/react-router";

// Avisos do LiveKit (telefone entrou ou saiu da sala): base da cobrança das ligações.
export const Route = createFileRoute("/api/public/webhooks/livekit")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { getLivekitEnv, verificarAvisoLivekit } = await import("@/lib/livekit.server");
        let env: ReturnType<typeof getLivekitEnv>;
        let aviso: Record<string, unknown>;
        try {
          env = getLivekitEnv();
          aviso = await verificarAvisoLivekit(env, await request.text(), request.headers.get("authorization"));
        } catch {
          return new Response("Assinatura inválida", { status: 401 });
        }
        try {
          const { receberAvisoLivekit } = await import("@/lib/voz.server");
          await receberAvisoLivekit(env, aviso);
          return Response.json({ received: true });
        } catch (e) {
          // Erro devolvido de propósito: o LiveKit tenta de novo.
          console.error("aviso livekit", e instanceof Error ? e.message : e);
          return new Response("Erro", { status: 500 });
        }
      },
    },
  },
});

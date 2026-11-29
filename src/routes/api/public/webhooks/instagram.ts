import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const id = z.string().regex(/^\d+$/).max(100);
const payload = z.object({ object: z.literal("instagram"), entry: z.array(z.object({ id,
  messaging: z.array(z.object({ sender: z.object({ id }).optional(), recipient: z.object({ id }).optional(), timestamp: z.number().optional(),
    message: z.object({ mid: z.string().min(1).max(500), text: z.string().max(10000).optional(), is_echo: z.boolean().optional(),
      is_deleted: z.boolean().optional(), app_id: z.union([z.string(), z.number()]).optional() }).optional(),
  })).max(100).optional(),
})).max(100) });

export const Route = createFileRoute("/api/public/webhooks/instagram")({ server: { handlers: {
  GET: async ({ request }) => {
    const url = new URL(request.url);
    const token = process.env["META_WHATSAPP_VERIFY_TOKEN"];
    if (!token || url.searchParams.get("hub.mode") !== "subscribe" || url.searchParams.get("hub.verify_token") !== token) return new Response("Forbidden", { status: 403 });
    const challenge = url.searchParams.get("hub.challenge");
    return challenge ? new Response(challenge, { headers: { "Content-Type": "text/plain" } }) : new Response("Invalid challenge", { status: 400 });
  },
  POST: async ({ request }) => {
    const signature = request.headers.get("x-hub-signature-256");
    const secret = process.env["META_APP_SECRET"];
    if (!secret || !signature || !/^sha256=[a-f0-9]{64}$/.test(signature)) return new Response("Unauthorized", { status: 401 });
    if (Number(request.headers.get("content-length") ?? 0) > 1024 * 1024) return new Response("Payload too large", { status: 413 });
    const body = await request.text();
    if (body.length > 1024 * 1024) return new Response("Payload too large", { status: 413 });
    const expected = createHmac("sha256", secret).update(body).digest();
    if (!timingSafeEqual(Buffer.from(signature.slice(7), "hex"), expected)) return new Response("Unauthorized", { status: 401 });
    let json: unknown;
    try { json = JSON.parse(body); } catch { return new Response("Invalid payload", { status: 400 }); }
    const result = payload.safeParse(json);
    if (!result.success) return new Response("Invalid payload", { status: 400 });
    const { processarEventosDirect } = await import("@/lib/instagram-direct-ai.server");
    const { emSegundoPlano } = await import("@/lib/segundo-plano.server");
    await emSegundoPlano(processarEventosDirect(result.data.entry).catch(() => { console.error("instagram direct: falha no processamento do evento"); }));
    return new Response("ok");
  },
} } });
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { z } from "zod";

const tokenSchema = z.object({
  access_token: z.string().min(1), refresh_token: z.string().min(1),
  open_id: z.string().min(1), scope: z.string(),
  expires_in: z.number().positive(), refresh_expires_in: z.number().positive(),
});

export function cifrarTikTok(value: string, secret: string): string {
  const iv = randomBytes(12);
  const key = createHash("sha256").update(secret).digest();
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}

export function decifrarTikTok(value: string, secret: string): string {
  const bytes = Buffer.from(value, "base64");
  const cipher = createDecipheriv("aes-256-gcm", createHash("sha256").update(secret).digest(), bytes.subarray(0, 12));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString("utf8");
}

export async function trocarCodigoTikTok(params: { clientKey: string; clientSecret: string; code: string; redirectUri: string }) {
  const response = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_key: params.clientKey, client_secret: params.clientSecret, code: params.code, grant_type: "authorization_code", redirect_uri: params.redirectUri }),
  });
  if (!response.ok) throw new Error(`TikTok não concluiu a autorização (HTTP ${response.status}).`);
  const parsed = tokenSchema.safeParse(await response.json());
  if (!parsed.success) throw new Error("TikTok recusou a autorização. Confira as permissões e tente novamente.");
  return parsed.data;
}

export async function nomePerfilTikTok(accessToken: string): Promise<string> {
  const response = await fetch("https://open.tiktokapis.com/v2/user/info/?fields=display_name", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error(`TikTok não carregou o perfil (HTTP ${response.status}).`);
  const result = z.object({ data: z.object({ user: z.object({ display_name: z.string().min(1) }) }), error: z.object({ code: z.string() }).optional() }).safeParse(await response.json());
  if (!result.success || (result.data.error && result.data.error.code !== "ok")) throw new Error("Não foi possível confirmar o perfil autorizado no TikTok.");
  return result.data.data.user.display_name;
}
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

export class ErroAutorizacaoTikTok extends Error {}

function erroTokenTikTok(body: unknown, status: number): ErroAutorizacaoTikTok {
  const parsed = z.object({ error: z.string(), error_description: z.string().optional(), log_id: z.string().optional() }).safeParse(body);
  const code = parsed.success ? parsed.data.error : "";
  const description = parsed.success ? (parsed.data.error_description ?? "").toLowerCase() : "";
  let reason = "O TikTok não informou um motivo reconhecido. Inicie uma nova conexão; se persistir, confira a configuração do aplicativo.";
  if (code === "invalid_client" || code === "unauthorized_client") reason = "O TikTok recusou as credenciais do aplicativo. Confira se a chave e o segredo pertencem ao mesmo aplicativo Sandbox.";
  else if (description.includes("redirect") || code === "redirect_uri_mismatch") reason = "O endereço de retorno não corresponde ao cadastrado no TikTok. Confira a Redirect URI no portal.";
  else if (code === "invalid_grant" || description.includes("expired") || description.includes("already used")) reason = "O código de autorização foi recusado: pode ter expirado, já ter sido utilizado ou não corresponder a este aplicativo. Feche a janela e conecte novamente.";
  else if (code === "invalid_scope" || description.includes("scope")) reason = "O TikTok recusou uma permissão solicitada. Confira os escopos habilitados no aplicativo Sandbox.";
  else if (code === "access_denied") reason = "O TikTok negou a autorização. Confira a conta usada e os usuários de teste autorizados no Sandbox.";
  else if (code === "rate_limit_exceeded" || status === 429) reason = "O TikTok limitou as tentativas de conexão. Aguarde alguns minutos antes de tentar novamente.";
  else if (code === "server_error" || code === "temporarily_unavailable" || status >= 500) reason = "O TikTok está temporariamente indisponível. Tente novamente em alguns minutos.";
  const safeCode = /^[a-z_]{1,60}$/.test(code) ? ` Motivo: ${code}.` : "";
  const logId = parsed.success ? parsed.data.log_id : undefined;
  const reference = logId && /^[a-zA-Z0-9_-]{1,100}$/.test(logId) ? ` Referência TikTok: ${logId}.` : "";
  return new ErroAutorizacaoTikTok(`Não foi possível concluir a conexão. ${reason}${safeCode}${reference}`);
}

export async function trocarCodigoTikTok(params: { clientKey: string; clientSecret: string; code: string; redirectUri: string }) {
  const response = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_key: params.clientKey, client_secret: params.clientSecret, code: params.code, grant_type: "authorization_code", redirect_uri: params.redirectUri }),
  }).catch(() => { throw new ErroAutorizacaoTikTok("Não foi possível comunicar com o TikTok. Tente conectar novamente em alguns minutos."); });
  const body: unknown = await response.json().catch(() => null);
  const parsed = tokenSchema.safeParse(body);
  const providerError = z.object({ error: z.string().min(1) }).safeParse(body);
  if (!response.ok || providerError.success || !parsed.success) throw erroTokenTikTok(body, response.status);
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
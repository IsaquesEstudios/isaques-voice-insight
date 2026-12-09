import { z } from "zod";

export const contatoEquipeSchema = z.object({
  email: z.string().trim().email("Informe um e-mail válido.").transform((v) => v.toLowerCase()),
  telefone: z.string().transform((v) => v.replace(/\D/g, "")).pipe(z.string().regex(/^[1-9]\d{9,14}$/, "Informe o WhatsApp com código do país, DDD e número.")),
});

export const MODELO_CONVITE_EQUIPE = "omniasyn_convite_equipe";
export function linkConviteEquipe(origin: string, token: string, tipo: "invite" | "recovery") {
  const url = new URL("/reset-password", origin);
  url.hash = new URLSearchParams({ token_hash: token, type: tipo }).toString();
  return url.toString();
}
export function convitePodeEnviar(status: string) { return status === "APPROVED"; }

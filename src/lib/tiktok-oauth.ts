export const TIKTOK_SCOPES = [
  "user.info.basic", "user.info.profile", "user.info.stats", "video.list",
  "video.manage", "video.collaboration", "smb.creator_data.read", "smb.partner_event.write", "im.direct_messages",
] as const;

export function validarEscoposTikTok(scopes: string[]): string[] {
  if (!scopes.length || scopes.some((scope) => !TIKTOK_SCOPES.some((known) => known === scope))) {
    throw new Error("Permissões do TikTok inválidas.");
  }
  return [...new Set(["user.info.basic", ...scopes])];
}

export function origemTikTokPermitida(origin: string, redirectUri: string): boolean {
  return origin === new URL(redirectUri).origin ||
    origin === "http://localhost:8080" ||
    origin === "https://id-preview--818d1939-d4df-4ca2-b1af-4e1dda55214f.lovable.app";
}
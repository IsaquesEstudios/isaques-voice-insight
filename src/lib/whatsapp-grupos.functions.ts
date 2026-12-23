// Grupos do WhatsApp pela API oficial (Meta Groups API). A lista e o convite
// são lidos direto da Meta, sem tabela própria.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { exigirPagina } from "@/lib/permissao-middleware";
import { explicarErroGrupo, LIMITES_GRUPO, linkConviteValido, pessoasDoGrupo } from "@/lib/whatsapp-grupos";

const GRAPH = "https://graph.facebook.com/v26.0";
const numero = z.string().regex(/^\d{5,30}$/, "Número inválido");
const grupo = z.string().regex(/^[A-Za-z0-9_=.:-]{5,120}$/, "Grupo inválido");

export type GrupoWhatsapp = { id: string; nome: string; criadoEm: string | null };

type Falha = { ok: false; erro: string };

async function chamarMeta(userId: string, phoneNumberId: string, caminho: string, corpo?: Record<string, unknown>) {
  let token: string;
  try {
    const { tokenDoNumero } = await import("./whatsapp-disparos.server");
    ({ token } = await tokenDoNumero(userId, phoneNumberId));
  } catch (e) {
    return { ok: false as const, erro: e instanceof Error ? e.message : "Número indisponível." };
  }
  let res: Response;
  try {
    res = await fetch(`${GRAPH}/${caminho}`, {
      method: corpo ? "POST" : "GET",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { ok: false as const, erro: "Não foi possível falar com a Meta agora. Tente novamente em instantes." };
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || json["error"]) {
    console.error(`Grupos WhatsApp [${res.status}]: ${JSON.stringify(json["error"] ?? {}).slice(0, 500)}`);
    return { ok: false as const, erro: explicarErroGrupo(json["error"] as never, res.status) };
  }
  return { ok: true as const, json };
}

export const listarGruposWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp-grupos")])
  .inputValidator((d) => z.object({ phoneNumberId: numero }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; grupos: GrupoWhatsapp[] } | Falha> => {
    const r = await chamarMeta(context.userId, data.phoneNumberId, `${data.phoneNumberId}/groups?limit=100`);
    if (!r.ok) return r;
    const lista = Array.isArray(r.json["data"]) ? (r.json["data"] as Record<string, unknown>[]) : [];
    const lerLista = (bruto: Record<string, unknown>[]): GrupoWhatsapp[] =>
      bruto.map((g) => {
        const criado = g["created_at"] ?? g["creation_timestamp"] ?? null;
        return {
          id: String(g["id"] ?? g["group_id"] ?? ""),
          nome: String(g["subject"] ?? "Grupo sem nome"),
          criadoEm: typeof criado === "number" ? new Date(criado * 1000).toISOString() : typeof criado === "string" ? criado : null,
        };
      }).filter((g) => g.id);
    // Algumas versões devolvem { data: { groups: [...] } }.
    const interno = !Array.isArray(r.json["data"]) && r.json["data"] && typeof r.json["data"] === "object"
      ? ((r.json["data"] as Record<string, unknown>)["groups"] as Record<string, unknown>[] | undefined)
      : undefined;
    return { ok: true, grupos: lerLista(Array.isArray(interno) ? interno : lista) };
  });

export const criarGrupoWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina(["/whatsapp-grupos", "/whatsapp"])])
  .inputValidator((d) =>
    z.object({
      phoneNumberId: numero,
      nome: z.string().trim().min(1, "Informe o nome do grupo").max(LIMITES_GRUPO.nome),
      descricao: z.string().trim().max(LIMITES_GRUPO.descricao).optional(),
      aprovarEntrada: z.boolean(),
    }).parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: true; grupoId: string | null } | Falha> => {
    const r = await chamarMeta(context.userId, data.phoneNumberId, `${data.phoneNumberId}/groups`, {
      messaging_product: "whatsapp",
      subject: data.nome,
      ...(data.descricao ? { description: data.descricao } : {}),
      join_approval_mode: data.aprovarEntrada ? "approval_required" : "auto_approve",
    });
    if (!r.ok) return r;
    const id = r.json["id"] ?? r.json["group_id"];
    return { ok: true, grupoId: typeof id === "string" ? id : null };
  });

export const obterConviteGrupoWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina(["/whatsapp-grupos", "/whatsapp"])])
  .inputValidator((d) => z.object({ phoneNumberId: numero, grupoId: grupo }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; link: string } | Falha> => {
    const r = await chamarMeta(context.userId, data.phoneNumberId, `${encodeURIComponent(data.grupoId)}/invite_link`);
    if (!r.ok) return r;
    const link = r.json["invite_link"];
    if (!linkConviteValido(link)) {
      return { ok: false, erro: "A Meta ainda não gerou o convite deste grupo. Tente de novo em alguns segundos." };
    }
    return { ok: true, link };
  });

/** Convida somente os números escolhidos, sem inserir participantes à força. */
export const enviarConvitesGrupoWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina(["/whatsapp-grupos", "/whatsapp"])])
  .inputValidator((d) => z.object({
    phoneNumberId: numero,
    grupoId: grupo,
    pessoas: z.array(z.string()).max(LIMITES_GRUPO.participantes).transform(pessoasDoGrupo),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { enviarConvites } = await import("./whatsapp-grupos.server");
    return enviarConvites(context.userId, data);
  });

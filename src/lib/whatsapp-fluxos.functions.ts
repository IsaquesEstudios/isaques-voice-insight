import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { exigirPagina } from "@/lib/permissao-middleware";
import type { FluxoDefinicao } from "@/lib/whatsapp-fluxos";

async function db() {
  const { chatDb } = await import("@/integrations/supabase/chat-db.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return chatDb as any;
}

export type FluxoResumo = {
  id: string;
  nome: string;
  ativo: boolean;
  numeros: string[];
  definicao: FluxoDefinicao;
  atualizado_em: string;
};

export const listarFluxosWhatsapp = createServerFn({ method: "GET" })
  .middleware([exigirPagina("/whatsapp-fluxos")])
  .handler(async ({ context }) => {
    const banco = await db();
    const [{ data, error }, { data: membros }] = await Promise.all([
      banco
        .from("whatsapp_fluxos")
        .select("id, nome, ativo, numeros, definicao, atualizado_em")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: true }),
      banco.from("equipe_membros").select("id, nome, funcao").eq("owner_id", context.userId).eq("ativo", true),
    ]);
    if (error) {
      if (/whatsapp_fluxos/.test(error.message)) {
        return { pendenteSql: true as const, fluxos: [] as FluxoResumo[], membros: [] as { id: string; nome: string; funcao: string }[] };
      }
      throw new Error(error.message);
    }
    return {
      pendenteSql: false as const,
      fluxos: (data ?? []) as FluxoResumo[],
      membros: (membros ?? []) as { id: string; nome: string; funcao: string }[],
    };
  });

const pos = z.object({ x: z.number(), y: z.number() });
const noSchema = z.discriminatedUnion("type", [
  z.object({ id: z.string(), type: z.literal("inicio"), position: pos, data: z.object({}).passthrough() }),
  z.object({ id: z.string(), type: z.literal("mensagem"), position: pos, data: z.object({ texto: z.string().max(4000) }) }),
  z.object({
    id: z.string(),
    type: z.literal("menu"),
    position: pos,
    data: z.object({
      pergunta: z.string().max(1000),
      opcoes: z.array(z.object({ id: z.string(), rotulo: z.string().max(100), membroId: z.string().uuid().nullable() })).max(20),
    }),
  }),
  z.object({ id: z.string(), type: z.literal("ia"), position: pos, data: z.object({ pergunta: z.string().max(1000) }) }),
  z.object({ id: z.string(), type: z.literal("avaliacao"), position: pos, data: z.object({ mensagem: z.string().max(1000) }) }),
]);

export const salvarFluxoWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp-fluxos")])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().uuid().nullable(),
        nome: z.string().trim().min(1, "Dê um nome ao fluxo.").max(80),
        ativo: z.boolean(),
        numeros: z.array(z.string().max(40)).max(50),
        definicao: z.object({
          nodes: z.array(noSchema).max(100),
          edges: z.array(z.object({ id: z.string(), source: z.string(), target: z.string(), sourceHandle: z.string().nullable().optional() })).max(300),
        }),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const banco = await db();
    if (data.ativo && data.numeros.length === 0) throw new Error("Escolha ao menos um número para ativar o fluxo.");
    const registro = {
      user_id: context.userId,
      nome: data.nome,
      ativo: data.ativo,
      numeros: data.numeros,
      definicao: data.definicao,
      atualizado_em: new Date().toISOString(),
    };
    if (data.id) {
      const { error } = await banco.from("whatsapp_fluxos").update(registro).eq("id", data.id).eq("user_id", context.userId);
      if (error) throw new Error(`Não foi possível salvar: ${error.message}`);
      return { id: data.id };
    }
    const { data: novo, error } = await banco.from("whatsapp_fluxos").insert(registro).select("id").single();
    if (error) throw new Error(`Não foi possível salvar: ${error.message}`);
    return { id: novo.id as string };
  });

export const excluirFluxoWhatsapp = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/whatsapp-fluxos")])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await (await db()).from("whatsapp_fluxos").delete().eq("id", data.id).eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

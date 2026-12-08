import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";
import { gravarModo, lerArmazenamento } from "./armazenamento.server";

export const obterArmazenamento = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => lerArmazenamento(context.userId));

export const salvarOtimizacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ modo: z.enum(["midias", "textos", "tudo"]) }).parse(d))
  .handler(async ({ data, context }) => {
    await gravarModo(context.userId, data.modo);
    return { ok: true };
  });

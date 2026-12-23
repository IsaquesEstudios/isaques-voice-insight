import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { exigirPagina } from "@/lib/permissao-middleware";
import { gravarModo, lerArmazenamento } from "./armazenamento.server";

export const obterArmazenamento = createServerFn({ method: "GET" })
  .middleware([exigirPagina("/configuracoes")])
  .handler(async ({ context }) => lerArmazenamento(context.userId));

export const salvarOtimizacao = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/configuracoes")])
  .inputValidator((d) => z.object({ modo: z.enum(["midias", "textos", "tudo"]) }).parse(d))
  .handler(async ({ data, context }) => {
    await gravarModo(context.userId, data.modo);
    return { ok: true };
  });

/** O backup reúne as conversas da conta inteira: só o dono ou um colaborador administrador pode ver e baixar. */
export const listarBackupsMensagens = createServerFn({ method: "GET" })
  .middleware([exigirPagina("/configuracoes")])
  .handler(async ({ context }) => {
    if (!context.isOwner) return { permitido: false as const, backups: [] };
    const { listarBackups } = await import("./backup-mensagens.server");
    return { permitido: true as const, backups: await listarBackups(context.userId) };
  });

export const baixarBackupMensagens = createServerFn({ method: "POST" })
  .middleware([exigirPagina("/configuracoes")])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    if (!context.isOwner) throw new Error("Somente o administrador da conta pode baixar o backup.");
    const { lerBackup } = await import("./backup-mensagens.server");
    return lerBackup(context.userId, data.id);
  });

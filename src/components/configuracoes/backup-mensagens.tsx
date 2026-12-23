import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";

import { Alert, Button, Card } from "@/design-system/the-cozy-codex-533835";
import { formatarTamanho } from "@/lib/armazenamento";
import { baixarBackupMensagens, listarBackupsMensagens } from "@/lib/armazenamento.functions";
import { translateError } from "@/lib/error-messages";
import { rotuloSemana } from "@/lib/semana";

/** Descompacta no navegador e salva como planilha. */
async function salvarPlanilha(conteudo: string, semana: string) {
  const bytes = Uint8Array.from(atob(conteudo), (c) => c.charCodeAt(0));
  const csv = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).blob();
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `omniasyn-mensagens-${semana}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function BackupMensagens() {
  const listar = useServerFn(listarBackupsMensagens);
  const baixar = useServerFn(baixarBackupMensagens);
  const lista = useQuery({ queryKey: ["backups-mensagens"], queryFn: () => listar(), staleTime: 60_000 });
  const download = useMutation({
    mutationFn: async (id: string) => {
      const { conteudo, semana } = await baixar({ data: { id } });
      await salvarPlanilha(conteudo, semana);
    },
    onError: (e) => toast.error(translateError(e, "Não foi possível baixar o backup.")),
  });
  if (lista.data && !lista.data.permitido) return null;
  const backups = lista.data?.backups ?? [];

  return (
    <Card>
      <header className="mb-[var(--space-4)]">
        <h2 className="text-[length:var(--text-md)] font-[number:var(--weight-semibold)] text-foreground">Backup semanal de mensagens</h2>
        <p className="text-[length:var(--text-xs)] text-muted-foreground">
          Toda segunda-feira, as mensagens de WhatsApp da semana anterior viram uma planilha. Guardamos as 12 últimas semanas. Fotos, áudios e arquivos não entram.
        </p>
      </header>
      {lista.isPending ? (
        <p role="status" className="text-[length:var(--text-sm)] text-muted-foreground">Carregando os backups…</p>
      ) : lista.isError ? (
        <Alert variant="warning">Não foi possível carregar os backups. Tente novamente em instantes.</Alert>
      ) : !backups.length ? (
        <p className="text-[length:var(--text-sm)] text-muted-foreground">O primeiro backup aparece aqui depois da primeira semana com mensagens.</p>
      ) : (
        <ul className="flex flex-col gap-[var(--space-2)]">
          {backups.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-[var(--space-3)] rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border p-[var(--space-3)]">
              <span className="min-w-0">
                <span className="block text-[length:var(--text-sm)] font-[number:var(--weight-medium)] text-foreground">{rotuloSemana(b.semana)}</span>
                <span className="block text-[length:var(--text-xs)] text-muted-foreground">{b.mensagens.toLocaleString("pt-BR")} mensagens · {formatarTamanho(b.bytes)}</span>
              </span>
              <Button variant="outline" disabled={download.isPending} onClick={() => download.mutate(b.id)}>
                {download.isPending && download.variables === b.id ? "Baixando…" : "Baixar"}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

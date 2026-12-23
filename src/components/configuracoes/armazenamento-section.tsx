import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";

import { Alert, Card, Progress } from "@/design-system/the-cozy-codex-533835";
import {
  DIAS_RETENCAO,
  LIMITE_ARMAZENAMENTO_BYTES,
  MODOS_OTIMIZACAO,
  PERCENTUAL_AVISO,
  formatarTamanho,
  percentualUso,
  precisaAvisar,
  type ModoOtimizacao,
} from "@/lib/armazenamento";
import { obterArmazenamento, salvarOtimizacao } from "@/lib/armazenamento.functions";
import { BackupMensagens } from "./backup-mensagens";
import { translateError } from "@/lib/error-messages";

export const CHAVE_ARMAZENAMENTO = ["armazenamento"] as const;

export function ArmazenamentoSection() {
  const qc = useQueryClient();
  const obter = useServerFn(obterArmazenamento);
  const salvar = useServerFn(salvarOtimizacao);
  const uso = useQuery({ queryKey: CHAVE_ARMAZENAMENTO, queryFn: () => obter(), staleTime: 60_000 });

  const mudar = useMutation({
    mutationFn: (modo: ModoOtimizacao) => salvar({ data: { modo } }),
    onSuccess: () => {
      toast.success("Forma de otimização salva.");
      qc.invalidateQueries({ queryKey: CHAVE_ARMAZENAMENTO });
    },
    onError: (e) => toast.error(translateError(e, "Não foi possível salvar a forma de otimização.")),
  });

  const dados = uso.data;
  const usado = dados?.usadoBytes ?? 0;
  const percentual = percentualUso(usado);
  const percentualTexto = `${percentual.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
  const modoAtual = mudar.isPending ? mudar.variables : dados?.modo;

  return (
    <div className="flex flex-col gap-[var(--space-6)]">
      <Card>
        <header className="mb-[var(--space-4)] flex items-end justify-between gap-[var(--space-3)]">
          <div className="min-w-0">
            <h2 className="text-[length:var(--text-md)] font-[number:var(--weight-semibold)] text-foreground">Armazenamento</h2>
            <p className="text-[length:var(--text-xs)] text-muted-foreground">
              Espaço ocupado pelas conversas guardadas no painel.
            </p>
          </div>
          {dados?.disponivel && (
            <p className="shrink-0 text-[length:var(--text-2xl)] font-[number:var(--weight-bold)] text-foreground">{percentualTexto}</p>
          )}
        </header>

        {uso.isPending ? (
          <p role="status" className="text-[length:var(--text-sm)] text-muted-foreground">Calculando o espaço usado…</p>
        ) : !dados?.disponivel ? (
          <Alert variant="warning">A medição do armazenamento ainda não foi ativada nesta conta.</Alert>
        ) : (
          <>
            <Progress value={percentual} max={100} aria-label={`Armazenamento usado: ${percentualTexto}`} />
            <div className="mt-[var(--space-2)] flex flex-wrap justify-between gap-[var(--space-2)] text-[length:var(--text-xs)] text-muted-foreground">
              <span>
                {formatarTamanho(usado)} de {formatarTamanho(LIMITE_ARMAZENAMENTO_BYTES)} usados
              </span>
              <span>
                Textos {formatarTamanho(dados.textoBytes)} · Imagens e arquivos {formatarTamanho(dados.midiaBytes)}
              </span>
            </div>
            {precisaAvisar(usado) && (
              <div className="mt-[var(--space-4)]">
                <Alert variant="warning">
                  Você já usou {PERCENTUAL_AVISO}% ou mais do seu armazenamento. Confira abaixo a forma de otimização.
                </Alert>
              </div>
            )}
          </>
        )}
      </Card>

      <Card>
        <fieldset disabled={mudar.isPending || uso.isPending} className="flex flex-col gap-[var(--space-3)]">
          <legend className="mb-[var(--space-3)]">
            <span className="block text-[length:var(--text-md)] font-[number:var(--weight-semibold)] text-foreground">Otimização automática</span>
            <span className="block text-[length:var(--text-xs)] text-muted-foreground">
              Escolha o que é removido do painel depois de {DIAS_RETENCAO} dias.
            </span>
          </legend>
          {MODOS_OTIMIZACAO.map((opcao) => (
            <label
              key={opcao.id}
              htmlFor={`otimizacao-${opcao.id}`}
              className="flex cursor-pointer items-start gap-[var(--space-3)] rounded-[var(--radius-md)] border-[length:var(--border-width)] border-border p-[var(--space-3)] has-[:checked]:border-primary"
            >
              <input
                id={`otimizacao-${opcao.id}`}
                type="radio"
                name="otimizacao"
                value={opcao.id}
                checked={modoAtual === opcao.id}
                onChange={() => mudar.mutate(opcao.id)}
                className="mt-[var(--space-1)] accent-primary"
              />
              <span className="min-w-0">
                <span className="block text-[length:var(--text-sm)] font-[number:var(--weight-medium)] text-foreground">{opcao.titulo}</span>
                <span className="block text-[length:var(--text-xs)] text-muted-foreground">{opcao.descricao}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="mt-[var(--space-4)]">
          <Alert variant="primary">
            A exclusão acontece somente aqui no painel. No WhatsApp e no Instagram, os dados continuam.
          </Alert>
        </div>
      </Card>

      <BackupMensagens />
    </div>
  );
}

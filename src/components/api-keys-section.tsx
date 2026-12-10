import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Check, Loader2 } from "lucide-react";

import { Button, Input } from "@/design-system/the-cozy-codex-533835";
import { getGeminiCredentialStatus, saveGeminiCredential } from "@/lib/whatsapp-ai.functions";

export function ApiKeysSection() {
  const queryClient = useQueryClient();
  const getStatus = useServerFn(getGeminiCredentialStatus);
  const saveCredential = useServerFn(saveGeminiCredential);
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const status = useQuery({ queryKey: ["gemini-credential"], queryFn: () => getStatus() });
  const configured = saved || status.data?.configured;
  const save = useMutation({
    mutationFn: () => {
      if (!apiKey?.trim()) throw new Error("Informe a nova chave Gemini.");
      return saveCredential({ data: { apiKey } });
    },
    onSuccess: () => {
      setSaved(true);
      setApiKey(null);
      toast.success("Chave Gemini salva com segurança.");
      queryClient.invalidateQueries({ queryKey: ["gemini-credential"] });
      queryClient.invalidateQueries({ queryKey: ["gemini-credential-status"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <form
      className="flex flex-col gap-(--space-2)"
      onSubmit={(event) => {
        event.preventDefault();
        if (apiKey?.trim() && !save.isPending) save.mutate();
      }}
    >
      <label htmlFor="gemini-key" className="text-(length:--text-md) font-semibold">Google Gemini</label>
      <div className="flex items-center gap-(--space-2)">
        <Input
          id="gemini-key"
          name="gemini-api-key"
          type="password"
          value={apiKey ?? (configured ? "••••••••••••" : "")}
          onFocus={(event) => {
            if (apiKey === null && configured) event.currentTarget.select();
          }}
          onChange={(event) => setApiKey(event.target.value.replace(/•/g, ""))}
          placeholder="Cole sua chave do Google AI Studio"
          className="min-w-0 flex-1"
          disabled={status.isPending || save.isPending}
          autoComplete="new-password"
          data-lpignore="true"
          data-1p-ignore="true"
        />
        <Button type="submit" disabled={!apiKey?.trim() || save.isPending || status.isPending}>
          {save.isPending ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Check aria-hidden="true" />}
          Salvar
        </Button>
      </div>
    </form>
  );
}

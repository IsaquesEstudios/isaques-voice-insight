import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Check, Loader2 } from "lucide-react";

import { Button, Input } from "@/design-system/the-cozy-codex-533835";
import {
  getGeminiCredentialStatus,
  getOpenAiCredentialStatus,
  saveGeminiCredential,
  saveOpenAiCredential,
} from "@/lib/whatsapp-ai.functions";

type CampoChaveProps = {
  id: string;
  titulo: string;
  descricao?: string;
  placeholder: string;
  link: string;
  sucesso: string;
  queryKeys: string[];
  consultar: () => Promise<{ configured: boolean }>;
  salvar: (input: { data: { apiKey: string } }) => Promise<unknown>;
};

function CampoChave({ id, titulo, descricao, placeholder, link, sucesso, queryKeys, consultar, salvar }: CampoChaveProps) {
  const queryClient = useQueryClient();
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const status = useQuery({ queryKey: [queryKeys[0]], queryFn: () => consultar() });
  const configured = saved || status.data?.configured;
  const save = useMutation({
    mutationFn: () => {
      if (!apiKey?.trim()) throw new Error("Informe a nova chave.");
      return salvar({ data: { apiKey } });
    },
    onSuccess: () => {
      setSaved(true);
      setApiKey(null);
      toast.success(sucesso);
      for (const key of queryKeys) queryClient.invalidateQueries({ queryKey: [key] });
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
      <label htmlFor={id} className="text-(length:--text-md) font-semibold">{titulo}</label>
      <div className="flex items-center gap-(--space-2)">
        <Input
          id={id}
          name={id}
          type="password"
          value={apiKey ?? (configured ? "••••••••••••" : "")}
          onFocus={(event) => {
            if (apiKey === null && configured) event.currentTarget.select();
          }}
          onChange={(event) => setApiKey(event.target.value.replace(/•/g, ""))}
          placeholder={placeholder}
          className="min-w-0 flex-1"
          disabled={status.isPending || save.isPending}
          autoComplete="new-password"
          data-lpignore="true"
          data-1p-ignore="true"
          aria-describedby={`${id}-descricao`}
        />
        <Button type="submit" disabled={!apiKey?.trim() || save.isPending || status.isPending}>
          {save.isPending ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Check aria-hidden="true" />}
          Salvar
        </Button>
      </div>
      <p id={`${id}-descricao`} className="text-(length:--text-sm) text-muted-foreground">
        {descricao ? `${descricao} ` : null}
        Para conseguir a chave da API, acesse{" "}
        <a href={link} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-4 hover:no-underline">
          este link
        </a>{" "}
        e cadastre sua chave API.
      </p>
    </form>
  );
}

export function ApiKeysSection() {
  const getGemini = useServerFn(getGeminiCredentialStatus);
  const saveGemini = useServerFn(saveGeminiCredential);
  const getOpenAi = useServerFn(getOpenAiCredentialStatus);
  const saveOpenAi = useServerFn(saveOpenAiCredential);

  return (
    <div className="flex flex-col gap-(--space-6)">
      <CampoChave
        id="gemini-key"
        titulo="Google Gemini"
        placeholder="Cole sua chave do Google AI Studio"
        link="https://aistudio.google.com/apikey"
        sucesso="Chave Gemini salva com segurança."
        queryKeys={["gemini-credential", "gemini-credential-status"]}
        consultar={getGemini}
        salvar={saveGemini}
      />
      <CampoChave
        id="openai-key"
        titulo="ChatGPT (reserva)"
        descricao="Opcional. Responde aos clientes no lugar do Gemini quando ele estiver fora do ar."
        placeholder="Cole sua chave da OpenAI"
        link="https://platform.openai.com/api-keys"
        sucesso="Chave do ChatGPT salva com segurança."
        queryKeys={["openai-credential"]}
        consultar={getOpenAi}
        salvar={saveOpenAi}
      />
    </div>
  );
}

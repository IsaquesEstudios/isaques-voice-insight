import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Key, Check, Loader2, Eye, EyeOff, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteGeminiCredential, getGeminiCredentialStatus, saveGeminiCredential } from "@/lib/whatsapp-ai.functions";

export function ApiKeysSection() {
  const queryClient = useQueryClient();
  const getStatus = useServerFn(getGeminiCredentialStatus);
  const saveCredential = useServerFn(saveGeminiCredential);
  const removeCredential = useServerFn(deleteGeminiCredential);
  const [apiKey, setApiKey] = useState("");
  const [show, setShow] = useState(false);
  const status = useQuery({ queryKey: ["gemini-credential"], queryFn: () => getStatus() });
  const save = useMutation({
    mutationFn: () => saveCredential({ data: { apiKey } }),
    onSuccess: () => {
      setApiKey("");
      toast.success("Chave Gemini salva com segurança.");
      queryClient.invalidateQueries({ queryKey: ["gemini-credential"] });
      queryClient.invalidateQueries({ queryKey: ["gemini-credential-status"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const remove = useMutation({
    mutationFn: () => removeCredential(),
    onSuccess: () => {
      toast.success("Chave Gemini removida.");
      queryClient.invalidateQueries({ queryKey: ["gemini-credential"] });
      queryClient.invalidateQueries({ queryKey: ["gemini-credential-status"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <Card className="border-border bg-card/20 backdrop-blur-2xl">
      <CardHeader>
        <CardTitle className="text-base font-semibold">API & Chaves</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-background/40 p-4">
          <div>
            <p className="text-sm font-medium">Google Gemini</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {status.data?.configured ? `Configurada · final ${status.data.lastFour}` : "Nenhuma chave configurada"}
            </p>
          </div>
          {status.data?.configured ? <Check className="text-success" /> : <Key className="text-muted-foreground" />}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="gemini-key">{status.data?.configured ? "Substituir chave" : "Chave da API Gemini"}</Label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Input id="gemini-key" name="gemini-api-key" type={show ? "text" : "password"} value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={status.data?.configured ? "Alterar chave" : "Cole sua chave do Google AI Studio"} className="pr-10" autoComplete="new-password" data-lpignore="true" data-1p-ignore="true" />
              <Button type="button" variant="ghost" size="icon" className="absolute right-0 top-0" aria-label={show ? "Ocultar chave" : "Mostrar chave"} onClick={() => setShow((value) => !value)}>{show ? <EyeOff /> : <Eye />}</Button>
            </div>
            <Button disabled={!apiKey.trim() || save.isPending} onClick={() => save.mutate()}>{save.isPending ? <Loader2 className="animate-spin" /> : <Check />}Salvar</Button>
          </div>
          <p className="text-xs text-muted-foreground">A chave é validada e armazenada criptografada. Ela nunca volta a aparecer por inteiro.</p>
        </div>
        {status.data?.configured ? <div className="flex justify-end"><Button variant="outline" disabled={remove.isPending} onClick={() => remove.mutate()}><Trash2 />Remover chave</Button></div> : null}
      </CardContent>
    </Card>
  );
}


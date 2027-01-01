import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Send, Sparkles } from "lucide-react";
import { Button, Textarea } from "@/design-system/the-cozy-codex-533835";
import { dica, mensagem, rotulo } from "./pagina";

/** Resposta escrita pela pessoa ou sugerida pela IA. Nada sai sem o clique em enviar. */
export function EditorResposta({ id, inicial = "", sugerir, enviar, aoEnviar, rotuloEnviar = "Responder" }: {
  id: string; inicial?: string; sugerir: () => Promise<{ texto: string }>; enviar: (texto: string) => Promise<unknown>; aoEnviar: (texto: string) => void; rotuloEnviar?: string;
}) {
  const [texto, setTexto] = useState(inicial);
  const [sugestao, setSugestao] = useState<string | null>(null);
  const pedir = useMutation({
    mutationFn: sugerir,
    // Com algo já escrito, a sugestão aparece ao lado e só entra se a pessoa quiser.
    onSuccess: (r) => (texto.trim() ? setSugestao(r.texto) : setTexto(r.texto)),
    onError: (e) => toast.error(mensagem(e, "Não foi possível sugerir agora.")),
  });
  const mandar = useMutation({
    mutationFn: () => enviar(texto.trim()),
    onSuccess: () => { toast.success("Resposta publicada."); aoEnviar(texto.trim()); },
    onError: (e) => toast.error(mensagem(e, "Não foi possível publicar a resposta.")),
  });
  const ocupado = pedir.isPending || mandar.isPending;
  return (
    <form className="flex flex-col gap-[var(--space-2)]" onSubmit={(e) => { e.preventDefault(); mandar.mutate(); }}>
      <label htmlFor={`resposta-${id}`} className={rotulo}>Sua resposta</label>
      <Textarea id={`resposta-${id}`} rows={3} maxLength={4000} value={texto} disabled={mandar.isPending} onChange={(e) => setTexto(e.target.value)} />
      {sugestao ? (
        <div className="flex flex-col gap-[var(--space-2)] rounded-md bg-muted p-[var(--space-3)]">
          <p className="whitespace-pre-wrap text-[length:var(--text-sm)] text-foreground">{sugestao}</p>
          <div className="flex flex-wrap gap-[var(--space-2)]">
            <Button type="button" size="sm" variant="outline" onClick={() => { setTexto(sugestao); setSugestao(null); }}>Trocar pelo texto sugerido</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setSugestao(null)}>Manter o meu</Button>
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-[var(--space-2)]">
        <Button type="submit" size="sm" disabled={ocupado || !texto.trim()}><Send aria-hidden="true" /> {mandar.isPending ? "Publicando…" : rotuloEnviar}</Button>
        <Button type="button" size="sm" variant="outline" disabled={ocupado} onClick={() => pedir.mutate()}><Sparkles aria-hidden="true" /> {pedir.isPending ? "Escrevendo…" : "Sugerir resposta"}</Button>
        <span className={dica}>A resposta fica pública.</span>
      </div>
    </form>
  );
}

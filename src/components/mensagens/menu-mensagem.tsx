import { ChevronDown, Copy } from "lucide-react";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** Seta no canto superior direito do balão; aparece ao passar o mouse (o balão precisa de `group relative`). */
export function MenuMensagem({ texto }: { texto?: string | null }) {
  const conteudo = texto?.trim();
  if (!conteudo) return null;
  async function copiar() {
    try { await navigator.clipboard.writeText(conteudo ?? ""); toast.success("Mensagem copiada."); }
    catch { toast.error("Não foi possível copiar a mensagem."); }
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="Opções da mensagem" title="Opções da mensagem" className="absolute right-1 top-1 rounded-sm bg-background/80 p-0.5 text-foreground opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100">
        <ChevronDown className="size-4" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={copiar}><Copy aria-hidden="true" />Copiar</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

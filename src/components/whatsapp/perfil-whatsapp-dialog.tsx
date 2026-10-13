import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Camera, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { obterPerfilWhatsapp, salvarPerfilWhatsapp } from "@/lib/whatsapp.functions";

const CATEGORIAS: { valor: string; rotulo: string }[] = [
  { valor: "PROF_SERVICES", rotulo: "Serviços profissionais" },
  { valor: "RETAIL", rotulo: "Varejo" },
  { valor: "FINANCE", rotulo: "Finanças e bancos" },
  { valor: "EDU", rotulo: "Educação" },
  { valor: "HEALTH", rotulo: "Saúde" },
  { valor: "BEAUTY", rotulo: "Beleza, spa e salão" },
  { valor: "APPAREL", rotulo: "Vestuário" },
  { valor: "AUTO", rotulo: "Automotivo" },
  { valor: "ENTERTAIN", rotulo: "Entretenimento" },
  { valor: "EVENT_PLAN", rotulo: "Eventos" },
  { valor: "GROCERY", rotulo: "Mercado" },
  { valor: "RESTAURANT", rotulo: "Restaurante" },
  { valor: "HOTEL", rotulo: "Hotelaria" },
  { valor: "TRAVEL", rotulo: "Viagem e turismo" },
  { valor: "GOVT", rotulo: "Governo" },
  { valor: "NONPROFIT", rotulo: "Sem fins lucrativos" },
  { valor: "OTHER", rotulo: "Outro" },
];

function paraBase64(f: File) {
  return new Promise<string>((ok, erro) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] ?? "");
    r.onerror = () => erro(new Error("Não foi possível ler a imagem."));
    r.readAsDataURL(f);
  });
}

export function PerfilWhatsappDialog({ numero, onClose }: { numero: { id: string; titulo: string } | null; onClose: () => void }) {
  const obter = useServerFn(obterPerfilWhatsapp);
  const salvar = useServerFn(salvarPerfilWhatsapp);
  const queryClient = useQueryClient();
  const perfil = useQuery({
    queryKey: ["whatsapp-perfil", numero?.id],
    queryFn: () => obter({ data: { id: numero!.id } }),
    enabled: Boolean(numero),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
  });
  const [about, setAbout] = useState("");
  const [description, setDescription] = useState("");
  const [vertical, setVertical] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [site1, setSite1] = useState("");
  const [site2, setSite2] = useState("");
  const [foto, setFoto] = useState<File | null>(null);
  const [previa, setPrevia] = useState<string | null>(null);
  const inputFoto = useRef<HTMLInputElement>(null);

  // Sempre que o diálogo abrir (ou os dados da Meta chegarem), preenche os campos com o perfil atual.
  useEffect(() => {
    const p = perfil.data;
    if (!numero || !p) return;
    setAbout(p.about); setDescription(p.description); setVertical(p.vertical === "UNDEFINED" ? "" : p.vertical);
    setEmail(p.email); setAddress(p.address); setSite1(p.websites[0] ?? ""); setSite2(p.websites[1] ?? "");
    setFoto(null); setPrevia(p.profile_picture_url);
  }, [perfil.data, numero]);

  const mutation = useMutation({
    mutationFn: async () => {
      const fotoDados = foto ? { base64: await paraBase64(foto), mime: foto.type, nome: foto.name } : null;
      return salvar({ data: { id: numero!.id, about, description, vertical, email, address, websites: [site1, site2], foto: fotoDados } });
    },
    onSuccess: () => {
      toast.success("Perfil do WhatsApp atualizado. Pode levar alguns minutos para aparecer para os clientes.");
      queryClient.invalidateQueries({ queryKey: ["whatsapp-perfil", numero?.id] });
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível salvar o perfil."),
  });

  return (
    <Dialog open={Boolean(numero)} onOpenChange={(a) => { if (!a && !mutation.isPending) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Editar perfil do WhatsApp</DialogTitle>
          <DialogDescription>{numero?.titulo} — é isso que seus clientes veem ao abrir o perfil da empresa.</DialogDescription>
        </DialogHeader>
        {perfil.isLoading || perfil.isFetching ? (
          <div className="flex justify-center py-10 text-muted-foreground"><Loader2 className="animate-spin" /></div>
        ) : perfil.isError ? (
          <p className="py-6 text-sm text-destructive">{perfil.error instanceof Error ? perfil.error.message : "Não foi possível carregar o perfil."}</p>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <button type="button" onClick={() => inputFoto.current?.click()} className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted" aria-label="Trocar foto de perfil">
                {previa ? <img src={previa} alt="Foto de perfil" className="h-full w-full object-cover" /> : <Camera className="h-6 w-6 text-muted-foreground" />}
              </button>
              <div className="space-y-1">
                <Button type="button" variant="outline" size="sm" onClick={() => inputFoto.current?.click()}><Camera className="mr-2 h-4 w-4" />Trocar foto</Button>
                <p className="text-xs text-muted-foreground">JPG ou PNG quadrado, até 5 MB.</p>
              </div>
              <input ref={inputFoto} type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (f.size > 5 * 1024 * 1024) { toast.error("A foto passa de 5 MB."); return; }
                setFoto(f); setPrevia(URL.createObjectURL(f));
              }} />
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between"><Label>Recado / Sobre</Label><span className="text-xs text-muted-foreground">{about.length}/139</span></div>
              <Input value={about} maxLength={139} onChange={(e) => setAbout(e.target.value)} placeholder="Ex.: Atendimento de seg. a sex., 9h às 18h" />
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between"><Label>Descrição da empresa</Label><span className="text-xs text-muted-foreground">{description.length}/512</span></div>
              <Textarea value={description} maxLength={512} rows={4} onChange={(e) => setDescription(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Categoria</Label>
              <Select value={vertical || undefined} onValueChange={setVertical}>
                <SelectTrigger><SelectValue placeholder="Selecione a categoria" /></SelectTrigger>
                <SelectContent>{CATEGORIAS.map((c) => <SelectItem key={c.valor} value={c.valor}>{c.rotulo}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5"><Label>E-mail de contato</Label><Input type="email" value={email} maxLength={128} onChange={(e) => setEmail(e.target.value)} /></div>
            <div className="space-y-1.5">
              <Label>Sites (até 2)</Label>
              <Input value={site1} onChange={(e) => setSite1(e.target.value)} placeholder="https://suaempresa.com.br" />
              <Input value={site2} onChange={(e) => setSite2(e.target.value)} placeholder="https://instagram.com/suaempresa" />
            </div>
            <div className="space-y-1.5"><Label>Endereço</Label><Input value={address} maxLength={256} onChange={(e) => setAddress(e.target.value)} /></div>
            <p className="text-xs text-muted-foreground">O nome de exibição não é alterado aqui: a Meta exige aprovação própria para trocá-lo.</p>
          </div>
        )}
        <DialogFooter>
          <Button disabled={mutation.isPending || !perfil.data} onClick={() => mutation.mutate()}>
            {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Salvar perfil
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

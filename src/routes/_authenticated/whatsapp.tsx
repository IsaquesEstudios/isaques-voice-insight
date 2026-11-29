import { motivoFalhaWhatsapp } from "@/lib/whatsapp-erros";
import { validarArquivoWhatsapp, motivoErroArquivoWhatsapp, mimeArquivoWhatsapp, type FiltroConversa } from "@/lib/whatsapp-conversa-regras";
import { Button as ActionButton } from "@/design-system/the-cozy-codex-533835";
import "@/components/whatsapp/conversa-controles.css";
import { MoreVertical, Pencil } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { WhatsAppText } from "@/components/whatsapp/whatsapp-text";
import { conversaAbertaWhatsapp } from "@/lib/whatsapp-ativo";
import { audioGlobal, useAudioGlobal } from "@/lib/audio-global";
import { createFileRoute, Link } from "@tanstack/react-router";
import { abrirConversaPendente, EVENTO_ABRIR_CONVERSA } from "@/lib/abrir-conversa";
import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Virtuoso } from "react-virtuoso";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Bot, CheckCheck, Download, FileText, ImageIcon, Loader2, MessageCircle, Mic, Paperclip, Pause, Pin, PinOff, Play, Plus, Search, Send, Smartphone, Smile, Square, CircleCheck, Trash2, UserRound, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const EMOJIS = ["😀","😂","😊","😍","😘","😉","😎","🤔","😅","😢","😭","😡","🙏","👍","👎","👏","🙌","💪","👋","🤝","❤️","🔥","✨","🎉","✅","❌","⭐","📌","📞","📅","💰","🚀"];
import { contarNaoLidasPorNumero } from "@/lib/whatsapp-nao-lidas.functions";
import { toast } from "sonner";

import { DashboardShell } from "@/components/dashboard/shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PromptInput, PromptInputBody, PromptInputFooter, PromptInputSubmit } from "@/components/ai-elements/prompt-input";
import { Textarea } from "@/components/ui/textarea";
import { getSupabaseBrowser } from "@/integrations/supabase/browser";
import {
  enviarMensagemWhatsapp,
  enviarMidiaWhatsapp,
  obterMidiaWhatsapp,
  listarConversasWhatsapp,
  listarMensagensWhatsapp,
  marcarConversaLida,
  listarNumerosWhatsapp,
  renomearContatoWhatsapp,
} from "@/lib/whatsapp.functions";
import { endWhatsappConversation, setWhatsappConversationTakeover } from "@/lib/whatsapp-ai.functions";
import { AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { salvarCacheImagemWhatsapp } from "@/lib/whatsapp.functions";
import {
  alternarTagConversa,
  criarTagWhatsapp,
  excluirConversaWhatsapp,
  listarTagsWhatsapp,
  excluirTagWhatsapp,
} from "@/lib/whatsapp-tags.functions";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** Reduz bastante uma imagem (JPEG leve) para economizar espaço e dados. */
async function reduzirImagem(origem: Blob | string, ladoMax: number, qualidade: number): Promise<Blob> {
  const url = typeof origem === "string" ? origem : URL.createObjectURL(origem);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Imagem inválida."));
      el.src = url;
    });
    const escala = Math.min(1, ladoMax / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * escala));
    canvas.height = Math.max(1, Math.round(img.height * escala));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Sem suporte a imagem.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Falha ao reduzir."))), "image/jpeg", qualidade),
    );
  } finally {
    if (typeof origem !== "string") URL.revokeObjectURL(url);
  }
}

function blobParaDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result));
    leitor.onerror = () => reject(leitor.error);
    leitor.readAsDataURL(blob);
  });
}


export const Route = createFileRoute("/_authenticated/whatsapp")({
  head: () => ({
    meta: [
      { title: "WhatsApp — Omniasyn" },
      {
        name: "description",
        content:
          "Acompanhe e responda as conversas de WhatsApp da sua empresa direto no painel.",
      },
      { property: "og:title", content: "WhatsApp — Omniasyn" },
      {
        property: "og:description",
        content: "Conversas de WhatsApp da sua empresa em um só lugar.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: WhatsappPage,
});

function hora(valor: string) {
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return "";
  const agora = new Date();
  const hoje =
    data.getFullYear() === agora.getFullYear() &&
    data.getMonth() === agora.getMonth() &&
    data.getDate() === agora.getDate();
  const relogio = data.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  if (hoje) return relogio;
  const dia = data.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  return `${dia} ${relogio}`;
}

function formatarTelefone(valor: string) {
  const digitos = valor.replace(/\D/g, "");

  if (digitos.length === 13 && digitos.startsWith("55")) {
    return `+${digitos.slice(0, 2)} ${digitos.slice(2, 4)} ${digitos.slice(4, 9)}-${digitos.slice(9)}`;
  }

  if (digitos.length === 12 && digitos.startsWith("55")) {
    return `+${digitos.slice(0, 2)} ${digitos.slice(2, 4)} ${digitos.slice(4, 8)}-${digitos.slice(8)}`;
  }

  return valor.startsWith("+") ? valor : `+${valor}`;
}

type MensagemMidia = {
  id: string;
  tipo: string;
  media_id?: string | null;
  media_mime?: string | null;
  media_nome?: string | null;
};

function formatarDuracao(segundos: number) {
  if (!Number.isFinite(segundos) || segundos < 0) return "0:00";
  const minutos = Math.floor(segundos / 60);
  const restante = Math.floor(segundos % 60);
  return `${minutos}:${String(restante).padStart(2, "0")}`;
}

const rotulosMidia: Record<string, string> = {
  audio: "🎤 Áudio",
  voice: "🎤 Áudio",
  image: "📷 Foto",
  video: "🎥 Vídeo",
  document: "📄 Documento",
  sticker: "🏷️ Figurinha",
};

function previaUltima(c: { ultima_mensagem?: string | null; ultima_direcao?: string | null; ultima_tipo?: string | null }) {
  const bruto = (c.ultima_mensagem ?? "").trim();
  const tipo = c.ultima_tipo ?? "";
  const tecnico = /^\[(audio|image|video|document|sticker|voice)\]$/i.test(bruto);
  let texto = bruto;
  if (rotulosMidia[tipo]) {
    const legenda = tecnico || /^(🎤|📷|📎|🎥|📄|🏷️)/u.test(bruto) ? "" : bruto;
    texto = tipo === "audio" || tipo === "voice" || !legenda ? rotulosMidia[tipo] : `${rotulosMidia[tipo].split(" ")[0]} ${legenda}`;
  } else if (tecnico) {
    texto = rotulosMidia[bruto.slice(1, -1).toLowerCase()] ?? bruto;
  }
  return c.ultima_direcao === "saida" ? `Você: ${texto}` : texto;
}

const barrasAudio = [
  "h-2", "h-3", "h-5", "h-3", "h-6", "h-4", "h-2.5", "h-5", "h-7", "h-3.5",
  "h-5", "h-2.5", "h-4", "h-6", "h-3", "h-5", "h-2", "h-5", "h-4", "h-7",
  "h-3", "h-5", "h-2.5", "h-6", "h-4", "h-7", "h-3.5", "h-5", "h-3", "h-4",
  "h-6", "h-3.5",
];

function PlayerAudio({ src, titulo = "Áudio do WhatsApp" }: { src: string; titulo?: string }) {
  const global = useAudioGlobal();
  const ativo = global.src === src;
  const [duracaoLocal, setDuracaoLocal] = useState(0);
  const tocando = ativo && global.tocando;
  const duracao = ativo && global.duracao > 0 ? global.duracao : duracaoLocal;
  const atual = ativo ? global.atual : 0;
  const progresso = duracao > 0 ? Math.min(atual / duracao, 1) : 0;
  useEffect(() => audioGlobal.montar(src), [src]);

  const alternar = () => audioGlobal.alternar(src, titulo);

  return (
    <div className="flex w-64 min-w-0 max-w-full items-center gap-3 py-1">
      <audio
        src={src}
        preload="metadata"
        className="hidden"
        onLoadedMetadata={(event) => setDuracaoLocal(event.currentTarget.duration)}
        onDurationChange={(event) => setDuracaoLocal(event.currentTarget.duration)}
      />
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="h-10 w-10 shrink-0 rounded-full bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground"
        onClick={alternar}
        aria-label={tocando ? "Pausar áudio" : "Reproduzir áudio"}
      >
        {tocando ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
      </Button>
      <div className="min-w-0 flex-1">
        <Button
          type="button"
          variant="ghost"
          className="flex h-8 w-full items-center gap-0.5 rounded-none p-0 hover:bg-transparent"
          aria-label={`Áudio em ${formatarDuracao(atual)} de ${formatarDuracao(duracao)}`}
          onClick={(event) => {
            if (!ativo || duracao <= 0) return;
            const caixa = event.currentTarget.getBoundingClientRect();
            audioGlobal.buscar(src, ((event.clientX - caixa.left) / caixa.width) * duracao);
          }}
        >
          {barrasAudio.map((altura, indice) => {
            const preenchida = indice / barrasAudio.length <= progresso;
            return (
              <span
                key={`${altura}-${indice}`}
                className={`w-1 flex-1 rounded-full transition-colors ${altura} ${
                  preenchida ? "bg-primary" : "bg-muted-foreground/35"
                }`}
              />
            );
          })}
        </Button>
        <div className="mt-0.5 flex items-center justify-between text-[10px] text-muted-foreground">
          <span>{formatarDuracao(atual)}</span>
          <span>{formatarDuracao(duracao)}</span>
        </div>
      </div>
    </div>
  );
}

function arquivoParaBase64(arquivo: Blob) {
  return new Promise<string>((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result).split(",")[1] ?? "");
    leitor.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
    leitor.readAsDataURL(arquivo);
  });
}

function canalParaPcm(canal: Float32Array, inicio: number, tamanho: number) {
  const pcm = new Int16Array(tamanho);
  for (let i = 0; i < tamanho; i += 1) {
    const amostra = Math.max(-1, Math.min(1, canal[inicio + i] ?? 0));
    pcm[i] = amostra < 0 ? amostra * 0x8000 : amostra * 0x7fff;
  }
  return pcm;
}

async function converterAudioParaMp3(gravacao: Blob) {
  const AudioContextClass = window.AudioContext;
  const audioContext = new AudioContextClass();
  try {
    const audioBuffer = await audioContext.decodeAudioData(await gravacao.arrayBuffer());
    const { Mp3Encoder } = await import("@breezystack/lamejs");
    const canais = Math.min(audioBuffer.numberOfChannels, 2);
    const esquerdo = audioBuffer.getChannelData(0);
    const direito = canais === 2 ? audioBuffer.getChannelData(1) : undefined;
    const encoder = new Mp3Encoder(canais, audioBuffer.sampleRate, 96);
    const partes: BlobPart[] = [];

    for (let inicio = 0; inicio < audioBuffer.length; inicio += 1152) {
      const tamanho = Math.min(1152, audioBuffer.length - inicio);
      const pcmEsquerdo = canalParaPcm(esquerdo, inicio, tamanho);
      const pcmDireito = direito ? canalParaPcm(direito, inicio, tamanho) : undefined;
      const codificado = encoder.encodeBuffer(pcmEsquerdo, pcmDireito);
      if (codificado.length > 0) partes.push(new Uint8Array(codificado));
    }

    const final = encoder.flush();
    if (final.length > 0) partes.push(new Uint8Array(final));
    if (partes.length === 0) throw new Error("A gravação ficou vazia.");
    return new Blob(partes, { type: "audio/mpeg" });
  } finally {
    await audioContext.close();
  }
}

function MidiaMensagem({ mensagem }: { mensagem: MensagemMidia }) {
  const baixar = useServerFn(obterMidiaWhatsapp);
  const guardarCache = useServerFn(salvarCacheImagemWhatsapp);
  const automatico = mensagem.tipo === "image" || mensagem.tipo === "audio" || mensagem.tipo === "sticker";
  const [abrir, setAbrir] = useState(automatico);
  const [expandida, setExpandida] = useState(false);

  const arquivo = useQuery({
    queryKey: ["whatsapp-midia", mensagem.id],
    queryFn: async () => {
      const r = await baixar({ data: { mensagemId: mensagem.id } });
      if (r.emCache || mensagem.tipo === "sticker" || !(mensagem.tipo === "image" || r.mime.startsWith("image/"))) return r;
      // Primeira abertura: reduz bem a imagem e guarda no banco para as próximas vezes.
      try {
        const leve = await blobParaDataUrl(await reduzirImagem(r.dataUrl, 900, 0.55));
        guardarCache({ data: { mensagemId: mensagem.id, dataUrl: leve } }).catch(() => undefined);
        return { ...r, dataUrl: leve, mime: "image/jpeg" };
      } catch {
        return r;
      }
    },
    enabled: abrir,
    staleTime: 10 * 60_000,
  });

  if (!abrir) {
    return (
      <Button type="button" variant="outline" size="sm" onClick={() => setAbrir(true)}>
        <Download /> Abrir arquivo
      </Button>
    );
  }
  if (arquivo.isLoading) {
    return (
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" /> Carregando arquivo...
      </span>
    );
  }
  if (arquivo.isError || !arquivo.data) {
    return <span className="text-xs text-destructive">Não foi possível abrir o arquivo.</span>;
  }
  if (mensagem.tipo === "sticker") {
    return <img src={arquivo.data.dataUrl} alt="Figurinha" className="h-32 w-32 object-contain" />;
  }
  if (mensagem.tipo === "image" || arquivo.data.mime.startsWith("image/")) {
    return (
      <>
        <Button
          type="button"
          variant="ghost"
          onClick={() => setExpandida(true)}
          className="block h-auto w-full max-w-full cursor-zoom-in overflow-hidden rounded-lg p-0 hover:bg-transparent"
          aria-label="Ampliar imagem"
        >
          <img
            src={arquivo.data.dataUrl}
            alt={arquivo.data.nome}
            className="block h-auto w-full max-w-full rounded-lg object-contain transition hover:opacity-90"
          />
        </Button>
        {expandida && (
          <div
            className="fixed inset-0 z-[100] flex flex-col bg-black/90 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            onClick={() => setExpandida(false)}
          >
            <div className="flex items-center justify-between gap-2 p-4" onClick={(e) => e.stopPropagation()}>
              <span className="truncate text-sm font-medium text-white">{arquivo.data.nome}</span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  asChild
                >
                  <a href={arquivo.data.dataUrl} download={arquivo.data.nome}>
                    <Download /> Baixar
                  </a>
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  onClick={() => setExpandida(false)}
                  aria-label="Fechar"
                >
                  <X />
                </Button>
              </div>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center p-4">
              <img
                src={arquivo.data.dataUrl}
                alt={arquivo.data.nome}
                className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              />
            </div>
          </div>
        )}
      </>
    );
  }
  if (mensagem.tipo === "audio" || arquivo.data.mime.startsWith("audio/")) {
    return <PlayerAudio src={arquivo.data.dataUrl} />;
  }
  return (
    <a
      href={arquivo.data.dataUrl}
      download={arquivo.data.nome}
      className="flex items-center gap-2 text-xs underline"
    >
      <FileText className="h-4 w-4" /> {arquivo.data.nome}
    </a>
  );
}

type DadosTags = {
  tags: { id: string; nome: string; cor: string | null }[];
  vinculos: { conversa_id: string; tag_id: string }[];
  aviso: string | null;
};

function TresPontos() {
  return (
    <span className="flex items-center justify-center gap-1.5 py-6" aria-label="Carregando conversas">
      {[0, 150, 300].map((atraso) => (
        <span
          key={atraso}
          className="size-2 animate-bounce rounded-full bg-muted-foreground/70"
          style={{ animationDelay: `${atraso}ms` }}
        />
      ))}
    </span>
  );
}

function WhatsappPage() {
  const queryClient = useQueryClient();
  const carregarConversas = useServerFn(listarConversasWhatsapp);
  const carregarMensagens = useServerFn(listarMensagensWhatsapp);
  const enviar = useServerFn(enviarMensagemWhatsapp);
  const enviarMidia = useServerFn(enviarMidiaWhatsapp);
  const alterarAtendimento = useServerFn(setWhatsappConversationTakeover);
  const carregarTags = useServerFn(listarTagsWhatsapp);
  const criarTag = useServerFn(criarTagWhatsapp);
  const alternarTag = useServerFn(alternarTagConversa);
  const excluirConversa = useServerFn(excluirConversaWhatsapp);
  const [novaTagDialog, setNovaTagDialog] = useState<{ conversaId: string } | null>(null);
  const [novaTagNome, setNovaTagNome] = useState("");
  const [novaTagCor, setNovaTagCor] = useState("#00acdc");
  const [paraExcluir, setParaExcluir] = useState<{ id: string; nome: string } | null>(null);
  const [tagParaExcluir, setTagParaExcluir] = useState<{ id: string; nome: string } | null>(null);
  const [tagsFiltro, setTagsFiltro] = useState<string[]>([]);
  const excluirTag = useServerFn(excluirTagWhatsapp);

  const tags = useQuery({ queryKey: ["whatsapp-tags"], queryFn: () => carregarTags() });
  const usoTagExcluir = useMemo(
    () => (tags.data?.vinculos ?? []).filter((v) => v.tag_id === tagParaExcluir?.id).length,
    [tags.data, tagParaExcluir],
  );
  const excluirTagMutation = useMutation({
    mutationFn: (tagId: string) => excluirTag({ data: { tagId } }),
    onSuccess: (_d, tagId) => {
      toast.success("Tag excluída.");
      setTagParaExcluir(null);
      setTagsFiltro((atual) => atual.filter((x) => x !== tagId));
      queryClient.invalidateQueries({ queryKey: ["whatsapp-tags"] });
      queryClient.invalidateQueries({ queryKey: ["whatsapp-conversas"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const tagsPorConversa = useMemo(() => {
    const info = new Map((tags.data?.tags ?? []).map((t) => [t.id, { nome: t.nome, cor: t.cor ?? "#00acdc" }]));
    const mapa = new Map<string, { id: string; nome: string; cor: string }[]>();
    for (const v of tags.data?.vinculos ?? []) {
      const tag = info.get(v.tag_id);
      if (!tag) continue;
      mapa.set(v.conversa_id, [...(mapa.get(v.conversa_id) ?? []), { id: v.tag_id, ...tag }]);
    }
    return mapa;
  }, [tags.data]);

  const criarTagMutation = useMutation({
    mutationFn: (entrada: { nome: string; cor: string; conversaId: string }) => criarTag({ data: entrada }),
    onSuccess: () => {
      setNovaTagDialog(null);
      setNovaTagNome("");
      setNovaTagCor("#00acdc");
      queryClient.invalidateQueries({ queryKey: ["whatsapp-tags"] });
      queryClient.invalidateQueries({ queryKey: ["whatsapp-conversas"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const alternarTagMutation = useMutation({
    mutationFn: (entrada: { conversaId: string; tagId: string; ativo: boolean }) =>
      alternarTag({ data: entrada }),
    // Retira ou aplica a tag na hora, sem esperar o banco responder.
    onMutate: async (entrada) => {
      await queryClient.cancelQueries({ queryKey: ["whatsapp-tags"] });
      const anterior = queryClient.getQueryData<DadosTags>(["whatsapp-tags"]);
      queryClient.setQueryData<DadosTags>(["whatsapp-tags"], (atual) => {
        if (!atual) return atual;
        const vinculos = entrada.ativo
          ? atual.vinculos.some((v) => v.conversa_id === entrada.conversaId && v.tag_id === entrada.tagId)
            ? atual.vinculos
            : [...atual.vinculos, { conversa_id: entrada.conversaId, tag_id: entrada.tagId }]
          : atual.vinculos.filter(
              (v) => !(v.conversa_id === entrada.conversaId && v.tag_id === entrada.tagId),
            );
        return { ...atual, vinculos };
      });
      return { anterior };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["whatsapp-tags"] });
      queryClient.invalidateQueries({ queryKey: ["whatsapp-conversas"] });
    },
    onError: (e: Error, _vars, contexto) => {
      if (contexto?.anterior) queryClient.setQueryData(["whatsapp-tags"], contexto.anterior);
      toast.error(e.message);
    },
  });
  const excluirMutation = useMutation({
    mutationFn: (conversaId: string) => excluirConversa({ data: { conversaId } }),
    onSuccess: (_d, conversaId) => {
      toast.success("Conversa excluída.");
      setParaExcluir(null);
      if (selecionada === conversaId) setSelecionada(null);
      queryClient.invalidateQueries({ queryKey: ["whatsapp-conversas"] });
      queryClient.invalidateQueries({ queryKey: ["whatsapp-tags"] });
      queryClient.removeQueries({ queryKey: ["whatsapp-mensagens", conversaId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const carregarNumeros = useServerFn(listarNumerosWhatsapp);

  const [selecionada, setSelecionada] = useState<string | null>(null);
  const renomearContato = useServerFn(renomearContatoWhatsapp);
  const [renomear, setRenomear] = useState<{ id: string; nome: string } | null>(null);
  const [renomearNome, setRenomearNome] = useState("");
  const renomearMutation = useMutation({
    mutationFn: (dados: { conversaId: string; nome: string }) => renomearContato({ data: dados }),
    onSuccess: () => {
      toast.success("Nome do contato atualizado.");
      setRenomear(null);
      queryClient.invalidateQueries({ queryKey: ["whatsapp-conversas"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const selecionadaRef = useRef<string | null>(null);
  selecionadaRef.current = selecionada;
  useEffect(() => {
    conversaAbertaWhatsapp.id = selecionada;
    return () => {
      conversaAbertaWhatsapp.id = null;
    };
  }, [selecionada]);
  useEffect(() => {
    const abrir = () => {
      if (abrirConversaPendente.id) {
        setSelecionada(abrirConversaPendente.id);
        abrirConversaPendente.id = null;
      }
    };
    abrir();
    window.addEventListener(EVENTO_ABRIR_CONVERSA, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_CONVERSA, abrir);
  }, []);
  const [tempoReal, setTempoReal] = useState(false);
  const [numeroFiltro, setNumeroFiltro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [filtroConversa, setFiltroConversa] = useState<FiltroConversa>("todos");
  const [conversasFixadas, setConversasFixadas] = useState<string[]>([]);
  const chaveFixadas = useRef<string | null>(null);
  useEffect(() => {
    let ativo = true;
    getSupabaseBrowser().auth.getSession().then(({ data }) => {
      if (!ativo || !data.session?.user.id) return;
      const chave = `omniasyn:whatsapp-fixadas:${data.session.user.id}`;
      chaveFixadas.current = chave;
      try {
        const valor: unknown = JSON.parse(localStorage.getItem(chave) ?? "[]");
        if (Array.isArray(valor)) setConversasFixadas(valor.filter((v): v is string => typeof v === "string").slice(0, 50));
      } catch { /* Lista inválida: começa vazia. */ }
    });
    return () => { ativo = false; };
  }, []);
  const alternarFixacao = (id: string) => {
    setConversasFixadas((atual) => {
      const novos = atual.includes(id) ? atual.filter((v) => v !== id) : [...atual, id];
      if (chaveFixadas.current) localStorage.setItem(chaveFixadas.current, JSON.stringify(novos));
      return novos;
    });
  };
  const [rascunho, setRascunho] = useState("");

  const numeros = useQuery({
    queryKey: ["whatsapp-numeros"],
    queryFn: () => carregarNumeros(),
  });

  const [buscaAtiva, setBuscaAtiva] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setBuscaAtiva(busca.trim()), 300);
    return () => clearTimeout(t);
  }, [busca]);

  // Conversas das tags selecionadas (qualquer uma delas), calculadas com os vínculos já carregados.
  const idsFiltro = useMemo(() => {
    if (tagsFiltro.length === 0) return null;
    const ids = new Set((tags.data?.vinculos ?? []).filter((v) => tagsFiltro.includes(v.tag_id)).map((v) => v.conversa_id));
    return [...ids].sort().slice(0, 500);
  }, [tagsFiltro, tags.data]);

  // Conversas: 30 por vez, carregando mais ao rolar (cursor por ultima_em).
  const conversas = useInfiniteQuery({
    queryKey: ["whatsapp-conversas", numeroFiltro, buscaAtiva, tagsFiltro, idsFiltro, filtroConversa],
    queryFn: ({ pageParam }) =>
      carregarConversas({
        data: { antes: pageParam, numero: numeroFiltro, busca: buscaAtiva || null, conversaIds: idsFiltro, filtro: filtroConversa },
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (ultima) => ultima.proximo,
    enabled: Boolean(numeroFiltro) || numeros.isFetched,
    // Conferência frequente: não depende só do aviso instantâneo.
    refetchInterval: 5_000,
    refetchOnWindowFocus: true,
    staleTime: 5_000,
  });

  // Abrir a conversa zera as notificações na hora.
  useEffect(() => {
    if (conversas.data && conversas.data.pages.every((p) => p.itens.length === 0) && conversas.hasNextPage && !conversas.isFetching) {
      void conversas.fetchNextPage();
    }
  }, [conversas.data, conversas.hasNextPage, conversas.isFetching]);
  const marcarLidaFn = useServerFn(marcarConversaLida);
  const abrirComoLida = (id: string) => {
    window.dispatchEvent(new CustomEvent("omniasyn-conversa-lida", { detail: id }));
    const zerar = (v: unknown): unknown => {
      if (Array.isArray(v)) return v.map(zerar);
      if (v && typeof v === "object") {
        const o = v as Record<string, unknown>;
        if (o.id === id && typeof o.nao_lidas === "number") return { ...o, nao_lidas: 0 };
        const out: Record<string, unknown> = {};
        for (const k of Object.keys(o)) out[k] = zerar(o[k]);
        return out;
      }
      return v;
    };
    // Desconta a conversa do contador do número no topo e dos totais.
    const conv = (conversas.data?.pages ?? [])
      .flatMap((p) => p.itens as unknown as { id: string; phone_number_id: string; nao_lidas: number }[])
      .find((c) => c.id === id);
    if (conv && conv.nao_lidas > 0) {
      void queryClient.cancelQueries({ queryKey: ["whatsapp-nao-lidas"] });
      queryClient.setQueryData(["whatsapp-nao-lidas"], (d: unknown) => {
        if (!d || typeof d !== "object") return d;
        const r = d as { porNumero?: Record<string, number>; totalConversas?: number; totalMensagens?: number };
        const porNumero = { ...(r.porNumero ?? {}) };
        porNumero[conv.phone_number_id] = Math.max(0, (porNumero[conv.phone_number_id] ?? 0) - 1);
        return {
          ...r,
          porNumero,
          totalConversas: Math.max(0, (r.totalConversas ?? 0) - 1),
          totalMensagens: Math.max(0, (r.totalMensagens ?? 0) - conv.nao_lidas),
        };
      });
    }
    queryClient.setQueriesData({ queryKey: ["whatsapp-conversas"] }, (d: unknown) => zerar(d));
    queryClient.setQueriesData({ queryKey: ["whatsapp-conversas-fixadas"] }, (d: unknown) => zerar(d));
    marcarLidaFn({ data: { conversaId: id } })
      .catch(() => toast.error("Não foi possível marcar a conversa como lida. Tente novamente."))
      .finally(() => {
        queryClient.invalidateQueries({ queryKey: ["whatsapp-nao-lidas"] });
        queryClient.invalidateQueries({ queryKey: ["whatsapp-conversas"] });
        queryClient.invalidateQueries({ queryKey: ["avisos-recuperacao"] });
      });
  };
  useEffect(() => {
    if (selecionada) abrirComoLida(selecionada);
  }, [selecionada]);

  const fixadas = useQuery({
    queryKey: ["whatsapp-conversas-fixadas", conversasFixadas, numeroFiltro, buscaAtiva, filtroConversa, idsFiltro],
    queryFn: () => carregarConversas({ data: { conversaIds: idsFiltro ? conversasFixadas.filter((id) => idsFiltro.includes(id)) : conversasFixadas,
      numero: numeroFiltro, busca: buscaAtiva || null, filtro: filtroConversa } }),
    enabled: conversasFixadas.length > 0,
    refetchInterval: 5_000,
  });
  const detalhesSelecionada = useQuery({
    queryKey: ["whatsapp-conversa-selecionada", selecionada],
    queryFn: () => carregarConversas({ data: { conversaIds: selecionada ? [selecionada] : [] } }),
    enabled: Boolean(selecionada),
    refetchInterval: 5_000,
  });
  useEffect(() => {
    const conversa = detalhesSelecionada.data?.itens[0];
    if (conversa?.id === selecionada) setNumeroFiltro(conversa.phone_number_id);
  }, [selecionada, detalhesSelecionada.data]);

  // Mensagens: últimas 40, buscando as mais antigas ao rolar para cima.
  const opcoesMensagens = (id: string) => ({
    queryKey: ["whatsapp-mensagens", id],
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      carregarMensagens({
        data: {
          conversaId: id,
          antes: pageParam,
          // Só conta como lida quando a pessoa está de fato olhando a tela.
          marcarLida:
            id === selecionadaRef.current &&
            typeof document !== "undefined" &&
            document.visibilityState === "visible" &&
            document.hasFocus(),
        },
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (primeira: { anterior: string | null }) => primeira.anterior,
    staleTime: 30_000,
  });
  const mensagens = useInfiniteQuery({
    ...opcoesMensagens(selecionada ?? ""),
    enabled: Boolean(selecionada),
    refetchInterval: selecionada ? 4_000 : false,
  });
  const preCarregar = (id: string) => {
    if (id === selecionada) return;
    queryClient.prefetchInfiniteQuery(opcoesMensagens(id) as any);
  };
  const listaMensagens = useMemo(
    () => [...(mensagens.data?.pages ?? [])].reverse().flatMap((p) => p.itens),
    [mensagens.data],
  );
  const totalAntigas = useMemo(
    () => (mensagens.data?.pages ?? []).slice(1).reduce((n, p) => n + p.itens.length, 0),
    [mensagens.data],
  );

  // Número fixado: aparece primeiro e abre selecionado.
  const [fixado, setFixado] = useState<string | null>(null);
  useEffect(() => {
    setFixado(localStorage.getItem("whatsapp-numero-fixado"));
  }, []);
  const fixar = (id: string | null) => {
    setFixado(id);
    if (id) localStorage.setItem("whatsapp-numero-fixado", id);
    else localStorage.removeItem("whatsapp-numero-fixado");
  };
  const contarNaoLidas = useServerFn(contarNaoLidasPorNumero);
  const naoLidas = useQuery({
    queryKey: ["whatsapp-nao-lidas"],
    queryFn: () => contarNaoLidas(),
    refetchInterval: 6_000,
  });
  useEffect(() => {
    queryClient.invalidateQueries({ queryKey: ["whatsapp-nao-lidas"] });
  }, [conversas.data, queryClient]);

  useEffect(() => {
    const lista = numeros.data ?? [];
    const fixo = fixado && lista.some((n) => n.phone_number_id === fixado) ? fixado : null;
    const primeiroNumero = fixo ?? lista[0]?.phone_number_id;
    if (!numeroFiltro && primeiroNumero) setNumeroFiltro(primeiroNumero);
  }, [numeroFiltro, numeros.data, fixado]);

  // Tempo real: o banco avisa assim que chega ou muda uma mensagem.
  // Agrupa avisos seguidos e recarrega só a conversa afetada (e só a 1ª página).
  useEffect(() => {
    const supabase = getSupabaseBrowser();
    const conversasAfetadas = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const aparar = (id: string) =>
      queryClient.setQueryData(["whatsapp-mensagens", id], (d: any) =>
        d?.pages?.length > 1 ? { pages: d.pages.slice(0, 1), pageParams: d.pageParams.slice(0, 1) } : d,
      );
    const agendar = (conversaId?: string | null, mensagens = true) => {
      if (conversaId && mensagens) conversasAfetadas.add(conversaId);
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        for (const id of conversasAfetadas) {
          queryClient.invalidateQueries({ queryKey: ["whatsapp-mensagens", id], refetchType: "active" });
        }
        conversasAfetadas.clear();
        queryClient.setQueriesData({ queryKey: ["whatsapp-conversas"] }, (d: any) =>
          d?.pages?.length > 1 ? { pages: d.pages.slice(0, 1), pageParams: d.pageParams.slice(0, 1) } : d,
        );
        queryClient.invalidateQueries({ queryKey: ["whatsapp-conversas"], refetchType: "active" });
        queryClient.invalidateQueries({ queryKey: ["whatsapp-nao-lidas"] });
      }, 800);
    };
    const canal = supabase
      .channel("whatsapp-tempo-real")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "whatsapp_mensagens" },
        (payload: any) => {
          const id = payload?.new?.conversa_id ?? payload?.old?.conversa_id ?? null;
          if (id && id !== selecionadaRef.current) aparar(id);
          agendar(id);
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "whatsapp_conversas" },
        () => agendar(null, false)
      )
      .subscribe((status: string) => setTempoReal(status === "SUBSCRIBED"));

    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(canal);
    };
  }, [queryClient]);

  // Envio sem travar: cada mensagem aparece na hora e entra numa fila,
  // que envia uma por vez na ordem em que foram escritas.
  type Pendente = { id: string; conversaId: string; texto: string; criado_em: string; erro?: boolean };
  const [pendentes, setPendentes] = useState<Pendente[]>([]);
  const filaRef = useRef<Promise<unknown>>(Promise.resolve());
  const lixeiraClicadaRef = useRef(false);
  const enviarMensagem = (textoBruto: string) => {
    const texto = textoBruto.trim();
    if (!texto || !selecionada) return;
    const item: Pendente = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      conversaId: selecionada,
      texto,
      criado_em: new Date().toISOString(),
    };
    setRascunho("");
    setPendentes((atual) => [...atual, item]);
    // Sobe a conversa para o topo na hora.
    queryClient.setQueriesData({ queryKey: ["whatsapp-conversas"] }, (d: any) =>
      d?.pages
        ? {
            ...d,
            pages: d.pages.map((p: any) => ({
              ...p,
              itens: p.itens.map((c: any) =>
                c.id === item.conversaId ? { ...c, ultima_em: item.criado_em, ultima_mensagem: item.texto, ultima_direcao: "saida", ultima_tipo: "text" } : c,
              ),
            })),
          }
        : d,
    );
    filaRef.current = filaRef.current.then(async () => {
      try {
        await enviar({ data: { conversaId: item.conversaId, texto: item.texto, enviadoEm: item.criado_em } });
        await queryClient.invalidateQueries({ queryKey: ["whatsapp-mensagens", item.conversaId] });
        setPendentes((atual) => atual.filter((p) => p.id !== item.id));
        queryClient.invalidateQueries({ queryKey: ["whatsapp-conversas"] });
      } catch (erro) {
        setPendentes((atual) => atual.map((p) => (p.id === item.id ? { ...p, erro: true } : p)));
        toast.error(erro instanceof Error ? erro.message : "Não foi possível enviar a mensagem.");
      }
    });
  };

  const exibidas = useMemo(() => {
    const doBanco = listaMensagens;
    const locais = pendentes
      .filter((p) => p.conversaId === selecionada)
      .map((p) => ({
        id: p.id,
        direcao: "saida",
        texto: p.texto,
        tipo: "text",
        status: p.erro ? "falhou" : "enviando",
        criado_em: p.criado_em,
        media_id: null as string | null,
        media_mime: null as string | null,
        media_nome: null as string | null,
      }));
    return [...doBanco, ...locais].sort((a, b) => a.criado_em.localeCompare(b.criado_em));
  }, [listaMensagens, pendentes, selecionada]);



  const inputImagemRef = useRef<HTMLInputElement>(null);
  const inputDocumentoRef = useRef<HTMLInputElement>(null);
  const gravadorRef = useRef<MediaRecorder | null>(null);
  const [gravando, setGravando] = useState(false);
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);
  const arquivosEnviados = useRef(new Set<string>());
  useEffect(() => {
    for (const mensagem of listaMensagens) {
      if (!arquivosEnviados.current.has(mensagem.id)) continue;
      if (mensagem.status?.startsWith("failed") || mensagem.status === "falhou") {
        arquivosEnviados.current.delete(mensagem.id);
        setErroArquivo(`O WhatsApp não entregou o arquivo: ${motivoFalhaWhatsapp(mensagem.status)}.`);
      } else if (mensagem.status === "delivered" || mensagem.status === "read") {
        arquivosEnviados.current.delete(mensagem.id);
      }
    }
  }, [listaMensagens]);

  const midiaMutation = useMutation({
    mutationFn: async (entrada: {
      arquivo: Blob;
      nome: string;
      tipo: "image" | "audio" | "document";
      mime: string;
    }) => {
      if (!selecionada) throw new Error("Selecione uma conversa para enviar o arquivo.");
      const mime = mimeArquivoWhatsapp(entrada.nome, entrada.mime);
      validarArquivoWhatsapp(entrada.tipo, mime, entrada.arquivo.size);
      const dadosBase64 = await arquivoParaBase64(entrada.arquivo);
      return enviarMidia({
        data: {
          conversaId: selecionada,
          tipo: entrada.tipo,
          mimeType: mime,
          nomeArquivo: entrada.nome,
          dadosBase64,
          legenda: rascunho.trim() || null,
        },
      });
    },
    onSuccess: (resultado) => {
      if (resultado.mensagemId) arquivosEnviados.current.add(resultado.mensagemId);
      setRascunho("");
      queryClient.invalidateQueries({ queryKey: ["whatsapp-mensagens", selecionada] });
      queryClient.invalidateQueries({ queryKey: ["whatsapp-conversas"] });
    },
    onError: (erro: Error) => setErroArquivo(motivoErroArquivoWhatsapp(erro.message)),
  });

  const iniciarGravacao = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const formatos = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"];
      const formato = formatos.find((f) => MediaRecorder.isTypeSupported(f)) ?? "";
      const gravador = new MediaRecorder(stream, formato ? { mimeType: formato } : undefined);
      const partes: Blob[] = [];
      gravador.ondataavailable = (evento) => {
        if (evento.data.size > 0) partes.push(evento.data);
      };
      gravador.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        setGravando(false);
        const gravado = new Blob(partes, { type: gravador.mimeType || "audio/webm" });
        if (gravado.size === 0) return;
        try {
          const audioMp3 = await converterAudioParaMp3(gravado);
          midiaMutation.mutate({
            arquivo: audioMp3,
            nome: `audio-${Date.now()}.mp3`,
            tipo: "audio",
            mime: "audio/mpeg",
          });
        } catch {
          toast.error("Não foi possível preparar o áudio. Grave novamente e tente enviar.");
        }
      };
      gravadorRef.current = gravador;
      gravador.start();
      setGravando(true);
    } catch {
      toast.error("Não conseguimos acessar o microfone. Libere a permissão no navegador.");
    }
  };

  const pararGravacao = () => gravadorRef.current?.stop();

  const atendimentoMutation = useMutation({
    mutationFn: (manual: boolean) => {
      if (!selecionada) throw new Error("Selecione uma conversa para alterar o atendimento.");
      return alterarAtendimento({ data: { conversationId: selecionada, manual } });
    },
    onSuccess: (_data, manual) => {
      toast.success(manual ? "Atendimento assumido por você." : "Assistente de IA reativado.");
      queryClient.invalidateQueries({ queryKey: ["whatsapp-conversas"] });
    },
    onError: (erro: Error) => toast.error(erro.message),
  });
  const encerrarAtendimento = useServerFn(endWhatsappConversation);
  const encerrarMutation = useMutation({
    mutationFn: () => {
      if (!selecionada) throw new Error("Selecione uma conversa.");
      return encerrarAtendimento({ data: { conversationId: selecionada } });
    },
    onSuccess: () => {
      toast.success("Atendimento encerrado e cliente avisado.");
      queryClient.invalidateQueries({ queryKey: ["whatsapp-conversas"] });
      queryClient.invalidateQueries({ queryKey: ["whatsapp-mensagens"] });
    },
    onError: (erro: Error) => toast.error(erro.message),
  });


  const lista = useMemo(() => {
    const vistos = new Set<string>();
    const itens = [...(conversasFixadas.length ? fixadas.data?.itens ?? [] : []), ...(conversas.data?.pages ?? []).flatMap((p) => p.itens)]
      .filter((c) => (vistos.has(c.id) ? false : (vistos.add(c.id), true)))
      // Conversa com a mensagem mais recente sempre no topo.
      .sort((a, b) => Number(conversasFixadas.includes(b.id)) - Number(conversasFixadas.includes(a.id)) || (b.ultima_em ?? "").localeCompare(a.ultima_em ?? ""));
    // Com filtro ativo, some na hora quem perdeu a tag (sem esperar o banco).
    if (tagsFiltro.length === 0 || !tags.data) return itens;
    return itens.filter((c) => (tagsPorConversa.get(c.id) ?? []).some((t) => tagsFiltro.includes(t.id)));
  }, [conversas.data, fixadas.data, conversasFixadas, tagsFiltro, tags.data, tagsPorConversa],
  );
  const listaNumeros = numeros.data ?? [];
  const conversaSelecionada = lista.find((conversa) => conversa.id === selecionada)
    ?? detalhesSelecionada.data?.itens.find((conversa) => conversa.id === selecionada);
  const numeroSelecionado = listaNumeros.find(
    (numero) => numero.phone_number_id === conversaSelecionada?.phone_number_id,
  );
  const possuiIa = Boolean(numeroSelecionado?.whatsapp_ai_agent_id);
  const rotuloNumero = (phoneNumberId: string) => {
    const n = listaNumeros.find((x) => x.phone_number_id === phoneNumberId);
    return n?.nome?.trim() || n?.display_phone_number || n?.phone_number_id || "Número";
  };
  const filtradas = lista;

  const acoesAtendimento = (<>
<AlertDialog>
                       <AlertDialogTrigger asChild>
                         <Button
                           variant="outline"
                           size="sm"
                           className="h-9 shrink-0 gap-1 px-2 text-xs sm:px-3 sm:text-sm"
                           title="Encerrar atendimento"
                           aria-label="Encerrar atendimento"
                           disabled={encerrarMutation.isPending}
                         >
                           {encerrarMutation.isPending ? <Loader2 className="animate-spin" /> : <CircleCheck />}
                           <span>Finalizar</span>
                         </Button>
                       </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Encerrar este atendimento?</AlertDialogTitle>
                          <AlertDialogDescription>
                            O cliente receberá uma mensagem informando que o atendimento foi encerrado, com o nome do atendente e a área. Se ele escrever de novo, a IA volta a atender.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancelar</AlertDialogCancel>
                          <AlertDialogAction onClick={() => encerrarMutation.mutate()}>Encerrar</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                    {possuiIa ? (
                      <Button
                        variant={conversaSelecionada?.manual_takeover ? "default" : "destructive"}
                        size="sm"
                        className={`h-9 shrink-0 gap-1 px-2 text-xs sm:px-3 sm:text-sm ${conversaSelecionada?.manual_takeover ? "bg-success text-success-foreground hover:bg-success/90" : ""}`}
                        title={
                          conversaSelecionada?.manual_takeover
                            ? "Clique para ativar a IA"
                            : "Clique para desativar a IA"
                        }
                        aria-label={
                          conversaSelecionada?.manual_takeover ? "Ativar IA" : "Desativar IA"
                        }
                        disabled={atendimentoMutation.isPending}
                        onClick={() => atendimentoMutation.mutate(!conversaSelecionada?.manual_takeover)}
                      >
                        {atendimentoMutation.isPending ? (
                          <Loader2 className="animate-spin" />
                        ) : conversaSelecionada?.manual_takeover ? (
                          <UserRound />
                        ) : (
                          <Bot />
                        )}
                        <span>{conversaSelecionada?.manual_takeover ? "Ligar IA" : "Desligar IA"}</span>
                      </Button>
                    ) : null}
                    
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="Opções da conversa" title="Opções da conversa">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => { if (selecionada) alternarFixacao(selecionada); }}>
                            <Pin className="whatsapp-pin" />{selecionada && conversasFixadas.includes(selecionada) ? "Desafixar conversa" : "Fixar conversa"}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => {
                              const nome = conversaSelecionada?.contato_nome ?? "";
                              if (!conversaSelecionada) return;
                              setRenomear({ id: conversaSelecionada.id, nome });
                              setRenomearNome(nome);
                            }}
                          >
                            <Pencil className="mr-2 h-4 w-4" />Alterar nome
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
  </>);

  return (
    <DashboardShell>
      <div className="-mt-2 flex flex-col gap-2 md:-mt-4 lg:-mt-5">
        {listaNumeros.length > 0 ? (
          <div className="flex min-w-0 items-center justify-between gap-3 border-b border-border/60 pt-2.5 pb-1.5">
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pt-3 pr-2 pb-1">

            {[...listaNumeros]
              .sort((a, b) => Number(b.phone_number_id === fixado) - Number(a.phone_number_id === fixado))
              .map((numero) => {
              const ativo = numeroFiltro === numero.phone_number_id;
              const rotulo = rotuloNumero(numero.phone_number_id);
              const qtd = naoLidas.data?.porNumero?.[numero.phone_number_id] ?? 0;
              const eFixo = fixado === numero.phone_number_id;

              return (
                <div key={numero.id} className="relative flex shrink-0 items-center">
                  <Button
                    type="button"
                    size="sm"
                    variant={ativo ? "default" : "outline"}
                    className="shrink-0 rounded-r-none"
                    onClick={() => {
                      setNumeroFiltro(numero.phone_number_id);
                      if (conversaSelecionada?.phone_number_id !== numero.phone_number_id) {
                        setSelecionada(null);
                      }
                    }}
                  >
                    <Smartphone />
                    {rotulo}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={ativo ? "default" : "outline"}
                    className="rounded-l-none border-l-0 px-2"
                    title={eFixo ? "Desafixar número" : "Fixar número"}
                    onClick={() => fixar(eFixo ? null : numero.phone_number_id)}
                  >
                    {eFixo ? <PinOff /> : <Pin className="opacity-60" />}
                  </Button>
                  {qtd > 0 ? (
                    <span className="absolute -right-1.5 -top-2 grid h-5 min-w-5 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
                      {qtd > 99 ? "99+" : qtd}
                    </span>
                  ) : null}
                </div>
              );
            })}
            </div>
          </div>
        ) : null}
        <div className="grid flex-1 gap-4 lg:grid-cols-[320px_1fr]">
          <Card className="border-border/60 bg-card/70">
            <CardContent className="flex h-[calc(100dvh-12.5rem)] min-h-[360px] flex-col gap-3 p-3">
              <div className="whatsapp-filtros" role="group" aria-label="Filtro de conversas">
                {(["todos", "ia", "pendente"] as const).map((filtro) => (
                  <ActionButton key={filtro} size="sm" variant={filtroConversa === filtro ? "primary" : "outline"}
                    aria-pressed={filtroConversa === filtro} onClick={() => setFiltroConversa(filtro)}>
                    {filtro === "todos" ? "Todos" : filtro === "ia" ? "IA" : "Pendente"}
                  </ActionButton>
                ))}
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar por nome, número ou tag"
                  className="pl-9"
                />
              </div>
              {(tags.data?.tags ?? []).length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {(tags.data?.tags ?? []).map((t) => {
                    const ativa = tagsFiltro.includes(t.id);
                    const cor = t.cor ?? "#00acdc";
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          setTagsFiltro((atual) => (ativa ? atual.filter((x) => x !== t.id) : [...atual, t.id]))
                        }
                        className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs transition-colors"
                        style={{
                          borderColor: cor,
                          backgroundColor: ativa ? cor : "transparent",
                          color: ativa ? "#fff" : cor,
                        }}
                      >
                        {t.nome}
                      </button>
                    );
                  })}
                </div>
              ) : null}
              <div className="min-h-0 flex-1">
                {conversas.isLoading || (conversas.isFetching && !conversas.isFetchingNextPage && filtradas.length === 0) ? (
                  <TresPontos />
                ) : filtradas.length === 0 ? (
                  <p className="px-2 py-6 text-center text-sm text-muted-foreground">
                    Nenhuma conversa por aqui ainda.
                  </p>
                ) : (
                  <Virtuoso
                    className="h-full"
                    data={filtradas}
                    computeItemKey={(_i, c) => c.id}
                    endReached={() => {
                      if (conversas.hasNextPage && !conversas.isFetchingNextPage) conversas.fetchNextPage();
                    }}
                    components={{
                      Footer: () =>
                        conversas.isFetchingNextPage ? (
                          <p className="py-2 text-center text-xs text-muted-foreground">Carregando...</p>
                        ) : null,
                    }}
                    itemContent={(_i, c) => (
                      <div className="pb-1 whatsapp-conversa-item">
                      <ContextMenu>
                      <ContextMenuTrigger asChild>
                      <button
                        onClick={() => {
                          setSelecionada(c.id);
                          if (selecionada === c.id) abrirComoLida(c.id);
                        }}
                        onMouseEnter={() => preCarregar(c.id)}
                        className={`w-full rounded-lg px-3 py-2 text-left transition-colors ${
                          selecionada === c.id
                            ? "bg-sidebar-accent text-primary"
                            : "hover:bg-muted/60"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-medium text-foreground">
                            {conversasFixadas.includes(c.id) ? <Pin className="whatsapp-pin" aria-label="Conversa fixada" /> : null}
                            {c.contato_nome ?? c.contato_wa_id}
                          </p>
                          {c.nao_lidas > 0 ? (
                            <Badge className="h-5 min-w-5 justify-center px-1 text-[10px]">
                              {c.nao_lidas}
                            </Badge>
                          ) : null}
                        </div>
                        <p className="truncate text-xs text-muted-foreground">
                          {previaUltima(c)}
                        </p>
                        <div className="flex items-center justify-between gap-2">
                          <p className="min-w-0 truncate text-[10px] text-muted-foreground/80">
                            via {rotuloNumero(c.phone_number_id)}
                          </p>
                          {c.ultima_em && !Number.isNaN(Date.parse(c.ultima_em)) ? (
                            <time
                              dateTime={c.ultima_em}
                              title={new Date(c.ultima_em).toLocaleString("pt-BR")}
                              className="shrink-0 text-[10px] tabular-nums text-muted-foreground"
                            >
                              {hora(c.ultima_em)}
                            </time>
                          ) : null}
                        </div>
                        {(tagsPorConversa.get(c.id) ?? []).length > 0 ? (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {(tagsPorConversa.get(c.id) ?? []).map((t) => (
                              <Badge
                                key={t.id}
                                variant="outline"
                                className="h-4 px-1.5 text-[9px] font-normal"
                                style={{ borderColor: t.cor, color: t.cor, backgroundColor: `${t.cor}1a` }}
                              >
                                {t.nome}
                              </Badge>
                            ))}
                          </div>
                        ) : null}
                      </button>
                      </ContextMenuTrigger>
                      <ContextMenuContent className="w-56">
                        <ContextMenuItem onSelect={() => alternarFixacao(c.id)}>
                          <Pin className="whatsapp-pin" />{conversasFixadas.includes(c.id) ? "Desafixar conversa" : "Fixar conversa"}
                        </ContextMenuItem>
                        <ContextMenuLabel className="truncate text-xs">
                          {c.contato_nome ?? formatarTelefone(c.contato_wa_id)}
                        </ContextMenuLabel>
                        <ContextMenuSeparator />
                        <ContextMenuSub>
                          <ContextMenuSubTrigger>Adicionar tag</ContextMenuSubTrigger>
                          <ContextMenuSubContent className="w-56">
                            <ContextMenuItem
                              onSelect={() => {
                                setNovaTagNome("");
                                setNovaTagCor("#00acdc");
                                setNovaTagDialog({ conversaId: c.id });
                              }}
                            >
                              Nova tag
                            </ContextMenuItem>
                            {(tags.data?.tags ?? []).length > 0 ? <ContextMenuSeparator /> : null}
                            {(tags.data?.tags ?? []).map((t) => {
                              const ativa = (tagsPorConversa.get(c.id) ?? []).some((x) => x.id === t.id);
                              return (
                                <ContextMenuCheckboxItem
                                  key={t.id}
                                  checked={ativa}
                                  onSelect={(e) => e.preventDefault()}
                                  onCheckedChange={(v) => {
                                    // Clique na lixeira não deve ligar/desligar a tag.
                                    if (lixeiraClicadaRef.current) {
                                      lixeiraClicadaRef.current = false;
                                      return;
                                    }
                                    alternarTagMutation.mutate({ conversaId: c.id, tagId: t.id, ativo: Boolean(v) });
                                  }}
                                >
                                  <span
                                    className="mr-1 inline-block size-2.5 rounded-full"
                                    style={{ backgroundColor: t.cor ?? "#00acdc" }}
                                  />
                                  <span className="flex-1 truncate">{t.nome}</span>
                                  <button
                                    type="button"
                                    aria-label={`Excluir tag ${t.nome}`}
                                    className="ml-2 rounded p-0.5 text-muted-foreground transition-colors duration-150 hover:bg-destructive/15 hover:text-destructive focus-visible:text-destructive"
                                    onPointerDown={(e) => {
                                      lixeiraClicadaRef.current = true;
                                      e.stopPropagation();
                                    }}
                                    onPointerUp={(e) => {
                                      lixeiraClicadaRef.current = true;
                                      e.stopPropagation();
                                    }}
                                    onMouseUp={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setTagParaExcluir({ id: t.id, nome: t.nome });
                                    }}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </ContextMenuCheckboxItem>
                              );
                            })}
                            {tags.data?.aviso ? (
                              <p className="px-2 py-1 text-[11px] text-destructive">{tags.data.aviso}</p>
                            ) : null}
                          </ContextMenuSubContent>
                        </ContextMenuSub>
                        <ContextMenuSeparator />
                        <ContextMenuItem
                          className="text-destructive focus:text-destructive"
                          onSelect={() =>
                            setParaExcluir({ id: c.id, nome: c.contato_nome ?? formatarTelefone(c.contato_wa_id) })
                          }
                        >
                          Excluir conversa
                        </ContextMenuItem>
                      </ContextMenuContent>
                      </ContextMenu>
                      {selecionada === c.id ? (
                        <ActionButton size="icon" variant="ghost" title={conversasFixadas.includes(c.id) ? "Desafixar conversa" : "Fixar conversa"}
                          aria-label={conversasFixadas.includes(c.id) ? "Desafixar conversa" : "Fixar conversa"} onClick={() => alternarFixacao(c.id)}>
                          {conversasFixadas.includes(c.id) ? <PinOff className="whatsapp-pin" /> : <Pin className="whatsapp-pin" />}
                        </ActionButton>
                      ) : null}
                      </div>
                    )}
                  />
                )}
              </div>
            </CardContent>
          </Card>

          <Card
            className={`border-border/60 bg-whatsapp-fundo md:bg-card/70 ${
              selecionada
                ? "fixed inset-0 z-50 rounded-none border-0 md:static md:z-auto md:rounded-xl md:border"
                : "hidden md:block"
            }`}
          >
            <CardContent className="flex h-dvh min-h-0 flex-col p-0 md:h-[calc(100dvh-12.5rem)] md:min-h-[360px]">
              {selecionada ? (
                <>
                  <div className="flex min-h-16 items-center justify-between gap-2 bg-card px-2 py-2 sm:gap-3 sm:px-4">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="shrink-0 rounded-full md:hidden"
                      aria-label="Voltar para conversas"
                      title="Voltar para conversas"
                      onClick={() => setSelecionada(null)}
                    >
                      <ArrowLeft />
                    </Button>
                    <div className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
                        <UserRound className="size-5" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[15px] font-medium">{conversaSelecionada?.contato_nome ?? conversaSelecionada?.contato_wa_id}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {conversaSelecionada?.atendente_nome
                            ? `Atendente: ${conversaSelecionada.atendente_nome}`
                            : conversaSelecionada ? formatarTelefone(conversaSelecionada.contato_wa_id) : ""}
                        </span>
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1 sm:gap-2">{acoesAtendimento}</div>
                  </div>
                  <div className="whatsapp-papel-parede min-h-0 flex-1">
                    <Virtuoso
                      key={`${selecionada}-${exibidas.length > 0 ? "c" : "v"}`}
                      className="h-full"
                      data={exibidas}
                      firstItemIndex={100_000 - totalAntigas}
                      initialTopMostItemIndex={{ index: "LAST", align: "end" }}
                      followOutput="smooth"
                      alignToBottom
                      computeItemKey={(_i, m) => m.id}
                      startReached={() => {
                        if (mensagens.hasNextPage && !mensagens.isFetchingNextPage) mensagens.fetchNextPage();
                      }}
                      components={{
                        Header: () =>
                          mensagens.isFetchingNextPage ? (
                            <p className="py-2 text-center text-xs text-muted-foreground">Carregando mensagens antigas...</p>
                          ) : <div className="h-4" />,
                        Footer: () => <div className="h-4" />,
                      }}
                      itemContent={(_i, m) => (
                        <div className="@container px-4 py-1.5">
                        <div className={`flex w-full ${m.direcao === "saida" ? "justify-end" : "justify-start"}`}>
                          <div className={`relative ${m.tipo === "image" && m.media_id ? "w-1/2 @min-[640px]:w-2/5 @min-[1024px]:w-[30%]" : "w-fit"} max-w-[50%] min-w-0 px-3 py-2 text-sm shadow-sm @min-[640px]:max-w-[40%] @min-[1024px]:max-w-[30%] ${m.direcao === "saida" ? "whatsapp-balao-saida rounded-lg rounded-tr-none bg-whatsapp-outgoing text-whatsapp-outgoing-foreground" : "rounded-lg rounded-tl-none bg-muted text-foreground"}`}>
                            {m.media_id ? (
                              <div className="mb-1">
                                <MidiaMensagem mensagem={m} />
                              </div>
                            ) : null}
                            {m.tipo === "audio" && !m.media_id ? (
                              <span className="flex min-w-0 items-center gap-2 py-1 text-xs">
                                <Mic className="h-4 w-4 shrink-0" />
                                Áudio recebido sem arquivo disponível
                              </span>
                            ) : !(m.tipo === "audio" && /^\s*\[?audio\]?\s*$/i.test(m.texto ?? "")) ? (
                              <span className="whitespace-pre-wrap break-words"><WhatsAppText text={m.texto} /></span>
                            ) : null}
                            <span className={`ml-3 inline-flex items-center whitespace-nowrap align-bottom text-[10px] ${m.direcao === "saida" ? "text-whatsapp-meta" : "text-muted-foreground"}`}>
                              {hora(m.criado_em)}
                              {m.status === "enviando" ? " · enviando..." : ""}
                              {m.direcao === "saida" && (m.status === "sent" || m.status === "delivered") ? (
                                <CheckCheck className="ml-1 size-3.5" />
                              ) : null}
                              {m.direcao === "saida" && (m.status === "read") ? (
                                <CheckCheck className="ml-1 size-3.5 text-primary" />
                              ) : null}
                            </span>
                            {m.status === "falhou" || m.status?.startsWith("failed") ? (
                              <span className="mt-1 block break-words text-right text-[11px] font-medium text-destructive">
                                {motivoFalhaWhatsapp(m.status)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        </div>
                      )}
                    />
                  </div>
                  <div className="flex items-end gap-1 bg-card px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-3">
                    <input
                      ref={inputImagemRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(event) => {
                        const arquivo = event.target.files?.[0];
                        event.target.value = "";
                        if (arquivo)
                          reduzirImagem(arquivo, 1280, 0.65)
                            .then((leve) =>
                              midiaMutation.mutate({
                                arquivo: leve,
                                nome: arquivo.name.replace(/\.[^.]+$/, "") + ".jpg",
                                tipo: "image",
                                mime: "image/jpeg",
                              }),
                            )
                            .catch(() => setErroArquivo("Não foi possível preparar a imagem. O arquivo pode estar danificado ou em um formato que seu navegador não consegue abrir. Envie uma imagem JPEG ou PNG."));
                      }}
                    />
                    <input
                      ref={inputDocumentoRef}
                      type="file"
                      className="hidden"
                      onChange={(event) => {
                        const arquivo = event.target.files?.[0];
                        event.target.value = "";
                        if (arquivo)
                          midiaMutation.mutate({
                            arquivo,
                            nome: arquivo.name,
                            tipo: "document",
                            mime: arquivo.type || "application/octet-stream",
                          });
                      }}
                    />
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button type="button" size="icon" variant="ghost" className="h-10 w-10 shrink-0 rounded-full text-muted-foreground" title="Anexar" aria-label="Anexar" disabled={midiaMutation.isPending || gravando}>
                          <Plus className="size-6" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent side="top" align="start" className="w-48">
                        <DropdownMenuItem onSelect={() => inputDocumentoRef.current?.click()}>
                          <FileText className="mr-2 h-4 w-4 text-primary" />Documento
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => inputImagemRef.current?.click()}>
                          <ImageIcon className="mr-2 h-4 w-4 text-primary" />Fotos e vídeos
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <div className="flex min-w-0 flex-1 items-end rounded-3xl bg-muted px-1">
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button type="button" size="icon" variant="ghost" className="h-10 w-10 shrink-0 rounded-full text-muted-foreground hover:bg-transparent" title="Emojis" aria-label="Emojis">
                            <Smile className="size-6" />
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent side="top" align="start" className="w-72 p-2">
                          <div className="grid grid-cols-8 gap-1">
                            {EMOJIS.map((e) => (
                              <button key={e} type="button" className="rounded p-1 text-xl hover:bg-muted" onClick={() => setRascunho((r) => r + e)}>
                                {e}
                              </button>
                            ))}
                          </div>
                        </PopoverContent>
                      </Popover>
                      {gravando ? (
                        <span className="flex min-h-10 flex-1 items-center gap-2 px-1 text-sm text-destructive">
                          <span className="size-2 animate-pulse rounded-full bg-destructive" />Gravando áudio...
                        </span>
                      ) : (
                        <Textarea
                          value={rascunho}
                          rows={1}
                          onChange={(event) => setRascunho(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" && !event.shiftKey) {
                              event.preventDefault();
                              enviarMensagem(rascunho);
                            }
                          }}
                          placeholder="Digite uma mensagem"
                          className="max-h-32 min-h-10 flex-1 resize-none border-0 bg-transparent px-1 py-2.5 text-[15px] shadow-none focus-visible:ring-0 dark:bg-transparent"
                        />
                      )}
                    </div>
                    {rascunho.trim() && !gravando ? (
                      <Button type="button" size="icon" className="h-10 w-10 shrink-0 rounded-full bg-success text-success-foreground hover:bg-success/90" title="Enviar" aria-label="Enviar" onClick={() => enviarMensagem(rascunho)}>
                        <Send className="size-5" />
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="icon"
                        variant={gravando ? "default" : "ghost"}
                        className={`h-10 w-10 shrink-0 rounded-full ${gravando ? "bg-success text-success-foreground hover:bg-success/90" : "text-muted-foreground"}`}
                        title={gravando ? "Parar e enviar áudio" : "Gravar áudio"}
                        aria-label={gravando ? "Parar e enviar áudio" : "Gravar áudio"}
                        disabled={midiaMutation.isPending}
                        onClick={() => (gravando ? pararGravacao() : iniciarGravacao())}
                      >
                        {midiaMutation.isPending ? <Loader2 className="animate-spin" /> : gravando ? <Send className="size-5" /> : <Mic className="size-6" />}
                      </Button>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-4 p-10 text-center">
                  <div className="grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary">
                    <MessageCircle className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-base font-semibold text-foreground">
                      {listaNumeros.length === 0
                        ? "Nenhum número conectado"
                        : "Nenhuma conversa selecionada"}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {listaNumeros.length === 0
                        ? "Conecte um número de WhatsApp para começar a receber mensagens."
                        : "Escolha uma conversa na lista ao lado para ver as mensagens."}
                    </p>
                  </div>
                  {listaNumeros.length === 0 ? (
                    <Button asChild variant="outline">
                      <Link to="/whatsapp-numeros">Conectar um número</Link>
                    </Button>
                  ) : null}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      <Dialog open={erroArquivo !== null} onOpenChange={(aberto) => { if (!aberto) setErroArquivo(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Não foi possível enviar o arquivo</DialogTitle>
            <DialogDescription>{erroArquivo}</DialogDescription>
          </DialogHeader>
          <DialogFooter><ActionButton onClick={() => setErroArquivo(null)}>Entendi</ActionButton></DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={Boolean(paraExcluir)} onOpenChange={(v) => !v && setParaExcluir(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir conversa com {paraExcluir?.nome}?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. A conversa, todas as mensagens, arquivos e tags dela
              serão apagados definitivamente do sistema.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={excluirMutation.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={excluirMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (paraExcluir) excluirMutation.mutate(paraExcluir.id);
              }}
            >
              {excluirMutation.isPending ? <Loader2 className="animate-spin" /> : null}
              Excluir definitivamente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={Boolean(tagParaExcluir)} onOpenChange={(v) => !v && setTagParaExcluir(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir a tag “{tagParaExcluir?.nome}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {usoTagExcluir > 0
                ? `${usoTagExcluir} ${usoTagExcluir === 1 ? "contato está usando" : "contatos estão usando"} esta tag. Ela será removida de todos. `
                : "Nenhum contato está usando esta tag. "}
              Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={excluirTagMutation.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={excluirTagMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (tagParaExcluir) excluirTagMutation.mutate(tagParaExcluir.id);
              }}
            >
              {excluirTagMutation.isPending ? <Loader2 className="animate-spin" /> : null}
              Excluir tag
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={Boolean(renomear)} onOpenChange={(v) => !v && setRenomear(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Alterar nome do contato</DialogTitle>
            <DialogDescription>
              O novo nome fica salvo nesta conversa, mesmo quando o cliente mandar novas mensagens.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (renomear && renomearNome.trim())
                renomearMutation.mutate({ conversaId: renomear.id, nome: renomearNome.trim() });
            }}
          >
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="renomear-contato">Nome</label>
              <Input
                id="renomear-contato"
                value={renomearNome}
                onChange={(e) => setRenomearNome(e.target.value)}
                placeholder="Ex.: Maria Silva"
                maxLength={60}
                autoFocus
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={renomearMutation.isPending} onClick={() => setRenomear(null)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={renomearMutation.isPending || !renomearNome.trim()}>
                {renomearMutation.isPending ? <Loader2 className="animate-spin" /> : null}
                Salvar
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(novaTagDialog)} onOpenChange={(v) => !v && setNovaTagDialog(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Nova tag</DialogTitle>
            <DialogDescription>Defina o nome e a cor. A tag já sai aplicada na conversa.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (novaTagDialog && novaTagNome.trim())
                criarTagMutation.mutate({
                  nome: novaTagNome.trim(),
                  cor: novaTagCor,
                  conversaId: novaTagDialog.conversaId,
                });
            }}
          >
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Nome</label>
              <Input
                value={novaTagNome}
                onChange={(e) => setNovaTagNome(e.target.value)}
                placeholder="Ex.: Cliente VIP"
                maxLength={40}
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Cor</label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={novaTagCor}
                  onChange={(e) => setNovaTagCor(e.target.value)}
                  className="h-10 w-14 cursor-pointer rounded-md border border-border bg-transparent p-1"
                  aria-label="Escolher cor"
                />
                <div className="flex flex-wrap gap-1.5">
                  {["#00acdc", "#2abb65", "#f59e0b", "#ef4444", "#8b5cf6", "#ec4899", "#64748b"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNovaTagCor(c)}
                      className="size-6 rounded-full border border-border/60 transition-transform hover:scale-110"
                      style={{
                        backgroundColor: c,
                        outline: novaTagCor === c ? `2px solid ${c}` : undefined,
                        outlineOffset: 2,
                      }}
                      aria-label={`Cor ${c}`}
                    />
                  ))}
                </div>
              </div>
              <Badge
                variant="outline"
                className="mt-1"
                style={{ borderColor: novaTagCor, color: novaTagCor, backgroundColor: `${novaTagCor}1a` }}
              >
                {novaTagNome.trim() || "Prévia da tag"}
              </Badge>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNovaTagDialog(null)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={!novaTagNome.trim() || criarTagMutation.isPending}>
                {criarTagMutation.isPending ? <Loader2 className="animate-spin" /> : null}
                Criar tag
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}

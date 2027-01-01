import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CalendarClock, Send, Trash2, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Alert, Badge, Button, Card, Input, Select } from "@/design-system/the-cozy-codex-533835";
import { descartarArquivoPostagem, excluirPostagemInstagram, painelPublicacoesGoogle, prepararArquivoPostagem, repetirPostagemInstagram, salvarPublicacaoRedes } from "@/lib/instagram-publicacoes.functions";
import { LIMITES_POSTAGEM, type MidiaPostagem } from "@/lib/instagram-publicacoes";
import type { EntradaNegocio, EntradaYoutube } from "@/lib/publicacoes-google";
import type { ServicoGoogle } from "@/lib/redes-google-regras";
import { apoio, Campo, dica, FalhaCarregar, mensagem, rotulo, titulo } from "./pagina";

const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const EM_ANDAMENTO = ["preparando", "processando", "publicando"];
const chave = (servico: ServicoGoogle) => ["publicacoes-google", servico];

export function CampoArquivo({ tipo, arquivo, mudar, ocupado }: { tipo: "IMAGE" | "VIDEO"; arquivo: File | null; mudar: (f: File | null) => void; ocupado: boolean }) {
  const campo = useRef<HTMLInputElement>(null), video = tipo === "VIDEO";
  function escolher(f: File | undefined) {
    if (!f) return;
    if (!(video ? /\.(mp4|mov)$/i : /\.jpe?g$/i).test(f.name)) return void toast.error(video ? "Use um vídeo em MP4 ou MOV." : "Use uma foto em JPEG.");
    if (f.size > (video ? LIMITES_POSTAGEM.videoBytes : LIMITES_POSTAGEM.imagemBytes)) return void toast.error(video ? "O vídeo pode ter até 100 MB." : "A foto pode ter até 8 MB.");
    mudar(f);
  }
  return (
    <div className="flex min-w-0 flex-col gap-[var(--space-2)]">
      <span className={rotulo}>{video ? "Vídeo" : "Foto (opcional)"}</span>
      <input ref={campo} type="file" className="sr-only" tabIndex={-1} aria-label={video ? "Escolher vídeo" : "Escolher foto"} accept={video ? "video/mp4,video/quicktime" : "image/jpeg"} disabled={ocupado}
        onChange={(e) => { escolher(e.target.files?.[0]); e.target.value = ""; }} />
      <div className="flex min-w-0 flex-wrap items-center gap-[var(--space-2)]">
        <Button type="button" variant="outline" disabled={ocupado} onClick={() => campo.current?.click()}><Upload aria-hidden="true" /> {arquivo ? "Trocar arquivo" : video ? "Escolher vídeo" : "Escolher foto"}</Button>
        {arquivo ? <><span className="min-w-0 truncate text-[length:var(--text-sm)] text-foreground">{arquivo.name}</span>
          <Button type="button" size="icon" variant="ghost" aria-label={`Remover ${arquivo.name}`} title="Remover arquivo" disabled={ocupado} onClick={() => mudar(null)}><Trash2 aria-hidden="true" /></Button></> : null}
      </div>
      <p className={dica}>{video ? "MP4 ou MOV, de até 100 MB. Vídeo curto em pé entra como Short." : "JPEG, de até 8 MB."}</p>
    </div>
  );
}

type Montar = (midias: MidiaPostagem[], agendadoPara: string | null) => EntradaYoutube | EntradaNegocio;
/** Confere as regras, envia o arquivo e coloca a publicação na fila. */
export function useEnviarPublicacao({ servico, contaId, arquivo, conferir, montar, limpar }: {
  servico: ServicoGoogle; contaId: string | undefined; arquivo: File | null; conferir: (e: never) => unknown; montar: Montar; limpar: () => void;
}) {
  const cliente = useQueryClient();
  const preparar = useServerFn(prepararArquivoPostagem), salvar = useServerFn(salvarPublicacaoRedes), descartar = useServerFn(descartarArquivoPostagem);
  const [quando, setQuando] = useState<"agora" | "agendar">("agora"), [data, setData] = useState(""), [etapa, setEtapa] = useState("");
  const tipo = servico === "youtube" ? "VIDEO" as const : "IMAGE" as const;
  const envio = useMutation({
    mutationFn: async () => {
      if (!contaId) throw new Error("Conecte a conta antes de publicar.");
      if (quando === "agendar" && !data) throw new Error("Escolha a data e o horário.");
      const agendadoPara = quando === "agendar" ? new Date(data).toISOString() : null;
      conferir(montar(arquivo ? [{ tipo, caminho: "pendente" }] : [], agendadoPara) as never);
      let caminho: string | undefined;
      try {
        if (arquivo) {
          setEtapa("Enviando o arquivo…");
          const p = await preparar({ data: { nome: arquivo.name, tipo } });
          caminho = p.caminho;
          const { error } = await supabase.storage.from("instagram-midia").uploadToSignedUrl(p.caminho, p.token, arquivo, { contentType: arquivo.type || (tipo === "VIDEO" ? "video/mp4" : "image/jpeg") });
          if (error) throw new Error("O arquivo não terminou de ser enviado. Tente novamente.");
        }
        setEtapa(agendadoPara ? "Salvando o agendamento…" : "Publicando…");
        const { midias, ...resto } = montar(caminho ? [{ tipo, caminho }] : [], agendadoPara);
        return await salvar({ data: { midias, destinos: [{ ...resto, rede: servico, contaId } as never] } });
      } catch (e) {
        if (caminho) await descartar({ data: { caminho } }).catch(() => undefined);
        throw e;
      }
    },
    onSuccess: (r) => { toast.success(r.agendada ? "Publicação agendada." : servico === "youtube" ? "Vídeo na fila. O envio ao YouTube começa em cerca de 1 minuto." : "Publicação enviada. Acompanhe o andamento na lista abaixo."); setData(""); setQuando("agora"); limpar(); },
    onError: (e) => toast.error(mensagem(e, "Não foi possível publicar.")),
    onSettled: () => { setEtapa(""); void cliente.invalidateQueries({ queryKey: chave(servico) }); },
  });
  const ocupado = envio.isPending;
  const rodape = (
    <>
      <div className="grid gap-[var(--space-4)] sm:grid-cols-2">
        <Campo id="pub-quando" nome="Quando publicar"><Select id="pub-quando" value={quando} disabled={ocupado} onChange={(e) => setQuando(e.target.value as typeof quando)}><option value="agora">Publicar agora</option><option value="agendar">Agendar</option></Select></Campo>
        {quando === "agendar" ? <Campo id="pub-data" nome="Data e horário" ajuda="No horário deste aparelho. A publicação sai sozinha, mesmo com o painel fechado."><Input id="pub-data" type="datetime-local" value={data} disabled={ocupado} onChange={(e) => setData(e.target.value)} /></Campo> : null}
      </div>
      <div className="flex flex-wrap items-center gap-[var(--space-3)]">
        <Button type="submit" disabled={ocupado || !contaId}>{quando === "agendar" ? <CalendarClock aria-hidden="true" /> : <Send aria-hidden="true" />}{ocupado ? "Enviando…" : quando === "agendar" ? "Agendar publicação" : "Publicar agora"}</Button>
        <p role="status" aria-live="polite" className={apoio}>{etapa}</p>
      </div>
    </>
  );
  return { ocupado, rodape, enviar: () => envio.mutate() };
}

export function ListaPublicacoes({ servico }: { servico: ServicoGoogle }) {
  const cliente = useQueryClient();
  const buscar = useServerFn(painelPublicacoesGoogle), excluir = useServerFn(excluirPostagemInstagram), repetir = useServerFn(repetirPostagemInstagram);
  const lista = useQuery({ queryKey: chave(servico), queryFn: () => buscar({ data: { servico } }), refetchInterval: (q) => (q.state.data?.postagens.some((p) => EM_ANDAMENTO.includes(p.status) || (p.status === "agendado" && Date.parse(p.agendadoPara) <= Date.now())) ? 10_000 : 60_000) });
  const acao = useMutation({
    mutationFn: (a: { id: string; repetir?: boolean }) => (a.repetir ? repetir({ data: { id: a.id } }) : excluir({ data: { id: a.id } })),
    onSuccess: () => void cliente.invalidateQueries({ queryKey: chave(servico) }), onError: (e) => toast.error(mensagem(e, "Não foi possível concluir.")),
  });
  const itens = lista.data?.postagens ?? [];
  return (
    <section aria-labelledby="lista-titulo" className="flex flex-col gap-[var(--space-3)]">
      <h2 id="lista-titulo" className={titulo}>Agendadas e publicadas</h2>
      {lista.isError || lista.data?.falha ? <FalhaCarregar texto={mensagem(lista.error, "Não foi possível carregar as publicações.")} tentar={() => void lista.refetch()} />
        : !itens.length ? <p className={apoio} role="status">{lista.isPending ? "Carregando publicações…" : "As publicações criadas aqui aparecem nesta lista."}</p> : null}
      {itens.map((p) => {
        const andando = EM_ANDAMENTO.includes(p.status), naFila = p.status === "agendado" && Date.parse(p.agendadoPara) <= Date.now();
        return (
          <Card key={p.id}>
            <div className="flex flex-col gap-[var(--space-3)] sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 flex-col gap-[var(--space-2)]">
                <div className="flex flex-wrap items-center gap-[var(--space-2)]">
                  <Badge variant={p.status === "publicado" ? "success" : p.status === "erro" ? "destructive" : andando ? "warning" : "primary"}>{p.status === "publicado" ? "Publicada" : p.status === "erro" ? "Não publicada" : andando ? "Publicando" : naFila ? "Na fila" : "Agendada"}</Badge>
                  <span className={apoio}>{dataHora(p.agendadoPara)}</span>
                </div>
                <p className="line-clamp-2 break-words text-[length:var(--text-sm)] text-foreground">{p.titulo}</p>
                {p.erro ? <p className="text-[length:var(--text-sm)] text-destructive" role="alert">{p.erro}</p> : null}
                {p.aviso ? <p className={apoio}>{p.aviso}</p> : null}
              </div>
              <div className="flex shrink-0 flex-wrap gap-[var(--space-2)]">
                {p.permalink ? <a href={p.permalink} target="_blank" rel="noreferrer" className="ds-button ds-button--sm ds-button--outline">{servico === "youtube" ? "Ver no YouTube" : "Ver no Google"}</a> : null}
                {p.status === "erro" ? <Button size="sm" variant="outline" disabled={acao.isPending} onClick={() => acao.mutate({ id: p.id, repetir: true })}>Tentar de novo</Button> : null}
                {!andando ? <Button size="sm" variant="ghost" disabled={acao.isPending} onClick={() => acao.mutate({ id: p.id })}>{p.status === "agendado" ? "Cancelar" : "Remover da lista"}</Button> : null}
              </div>
            </div>
          </Card>
        );
      })}
      {itens.some((p) => p.status === "publicado") ? <Alert>Remover da lista não apaga a publicação na rede.</Alert> : null}
    </section>
  );
}

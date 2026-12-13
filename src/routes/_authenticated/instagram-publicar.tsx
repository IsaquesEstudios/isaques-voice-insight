import { useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { CalendarClock, Clapperboard, CircleDot, ImageIcon, Images, Instagram, Link2, Send, Trash2, Upload, Video } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useInstagram, SeletorContaInstagram } from "@/lib/instagram-conexao";
import { removerMidiaInstagram } from "@/lib/instagram.functions";
import {
  excluirPostagemInstagram, painelPostagensInstagram, prepararArquivoPostagem, repetirPostagemInstagram, salvarPostagemInstagram,
} from "@/lib/instagram-publicacoes.functions";
import {
  LIMITES_POSTAGEM as L, NOMES_TIPO, RECURSOS, contarLegenda, normalizarPostagem,
  type EntradaPostagem, type MidiaPostagem, type OpcoesPostagem, type TipoMidia, type TipoPostagem,
} from "@/lib/instagram-publicacoes";
import { DashboardShell } from "@/components/dashboard/shell";
import { InstagramNavegacao } from "@/components/instagram/instagram-navegacao";
import { RedesSociaisFaixa } from "@/components/whatsapp/whatsapp-navegacao";
import { Alert, Badge, Button, Card, Input, Progress, Select, Switch, Textarea } from "@/design-system/the-cozy-codex-533835";

export const Route = createFileRoute("/_authenticated/instagram-publicar")({
  head: () => ({
    meta: [
      { title: "Publicações do Instagram — Omniasyn" },
      { name: "description", content: "Publique e agende fotos, carrosséis, Reels e Stories no Instagram." },
      { property: "og:title", content: "Publicações do Instagram — Omniasyn" },
      { property: "og:description", content: "Agendamento de publicações do Instagram na Omniasyn." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PublicacoesPage,
});

type Item = { id: string; tipo: TipoMidia; arquivo?: File; url?: string; alt: string };
const TIPOS: { tipo: TipoPostagem; icon: typeof ImageIcon; dica: string }[] = [
  { tipo: "FOTO", icon: ImageIcon, dica: "Uma foto em JPEG, de até 8 MB." },
  { tipo: "CARROSSEL", icon: Images, dica: "De 2 a 20 fotos e vídeos, na ordem em que forem adicionados. Conta como 1 publicação no limite." },
  { tipo: "REELS", icon: Clapperboard, dica: "Um vídeo em MP4 ou MOV, de 3 segundos a 15 minutos e até 100 MB." },
  { tipo: "STORY", icon: CircleDot, dica: "Uma foto em JPEG ou um vídeo de até 60 segundos. Fica no ar por 24 horas, sem legenda nem figurinhas." },
];
const EM_ANDAMENTO = ["preparando", "processando", "publicando"];
const rotulo = "text-[length:var(--text-sm)] font-[number:var(--weight-medium)] text-foreground";
const dica = "text-[length:var(--text-xs)] text-muted-foreground";
const titulo = "font-[number:var(--weight-semibold)] text-foreground";
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const tipoDoArquivo = (nome: string): TipoMidia | null => {
  const ext = nome.split("?")[0]?.split(".").pop()?.toLowerCase() ?? "";
  return ["jpg", "jpeg"].includes(ext) ? "IMAGE" : ["mp4", "mov"].includes(ext) ? "VIDEO" : null;
};

function Campo({ id, nome, ajuda, children }: { id: string; nome: string; ajuda?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-[var(--space-2)]">
      <label htmlFor={id} className={rotulo}>{nome}</label>
      {children}
      {ajuda ? <p className={dica}>{ajuda}</p> : null}
    </div>
  );
}

function Chave({ id, nome, ajuda, ...props }: { id: string; nome: string; ajuda?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-start gap-[var(--space-3)]">
      <Switch id={id} checked={props.checked} disabled={props.disabled} onChange={(e) => props.onChange(e.target.checked)} />
      <div className="min-w-0">
        <label htmlFor={id} className={rotulo}>{nome}</label>
        {ajuda ? <p className={dica}>{ajuda}</p> : null}
      </div>
    </div>
  );
}

function PublicacoesPage() {
  const ig = useInstagram();
  const igId = ig.conexao?.igId;
  const queryClient = useQueryClient();
  const carregar = useServerFn(painelPostagensInstagram);
  const preparar = useServerFn(prepararArquivoPostagem);
  const salvar = useServerFn(salvarPostagemInstagram);
  const excluir = useServerFn(excluirPostagemInstagram);
  const repetir = useServerFn(repetirPostagemInstagram);
  const removerArquivo = useServerFn(removerMidiaInstagram);

  const [tipo, setTipo] = useState<TipoPostagem>("FOTO");
  const [itens, setItens] = useState<Item[]>([]);
  const [link, setLink] = useState("");
  const [legenda, setLegenda] = useState("");
  const [colaboradores, setColaboradores] = useState("");
  const [marcacoes, setMarcacoes] = useState("");
  const [localId, setLocalId] = useState("");
  const [capa, setCapa] = useState<File | null>(null);
  const [capaSegundos, setCapaSegundos] = useState("");
  const [noFeed, setNoFeed] = useState(true);
  const [nomeAudio, setNomeAudio] = useState("");
  const [teste, setTeste] = useState<"" | "MANUAL" | "SS_PERFORMANCE">("");
  const [geradoPorIa, setGeradoPorIa] = useState(false);
  const [primeiroComentario, setPrimeiroComentario] = useState("");
  const [semComentarios, setSemComentarios] = useState(false);
  const [quando, setQuando] = useState<"agora" | "agendar">("agora");
  const [data, setData] = useState("");
  const [etapa, setEtapa] = useState("");
  const seletor = useRef<HTMLInputElement>(null);
  const seletorCapa = useRef<HTMLInputElement>(null);

  const painel = useQuery({
    queryKey: ["instagram-postagens", igId], enabled: Boolean(igId),
    queryFn: () => { if (!igId) throw new Error("Instagram não conectado."); return carregar({ data: { igId } }); },
    refetchInterval: (q) => (q.state.data?.postagens.some((p) => EM_ANDAMENTO.includes(p.status)) ? 5000 : 60_000),
  });
  const atualizar = () => queryClient.invalidateQueries({ queryKey: ["instagram-postagens", igId] });

  const rec = RECURSOS[tipo];
  const info = TIPOS.find((t) => t.tipo === tipo);
  const contagem = contarLegenda(legenda);
  const multiplo = tipo === "CARROSSEL";
  const aceita = tipo === "FOTO" ? "image/jpeg" : tipo === "REELS" ? "video/mp4,video/quicktime" : "image/jpeg,video/mp4,video/quicktime";

  function trocarTipo(novo: TipoPostagem) { setTipo(novo); setItens([]); setCapa(null); }

  function adicionar(novos: Item[]) {
    const validos = novos.filter((n) => {
      if (tipo === "FOTO" && n.tipo !== "IMAGE") { toast.error("A foto precisa ser uma imagem em JPEG."); return false; }
      if (tipo === "REELS" && n.tipo !== "VIDEO") { toast.error("O Reels precisa ser um vídeo em MP4 ou MOV."); return false; }
      const max = n.tipo === "IMAGE" ? L.imagemBytes : L.videoBytes;
      if (n.arquivo && n.arquivo.size > max) { toast.error(`${n.arquivo.name}: ${n.tipo === "IMAGE" ? "fotos têm limite de 8 MB" : "vídeos têm limite de 100 MB"}.`); return false; }
      return true;
    });
    setItens((atuais) => (multiplo ? [...atuais, ...validos].slice(0, L.carrosselMax) : validos.slice(0, 1)));
  }

  function escolherArquivos(lista: FileList | null) {
    const novos: Item[] = [];
    for (const arquivo of Array.from(lista ?? [])) {
      const t = tipoDoArquivo(arquivo.name);
      if (!t) { toast.error(`${arquivo.name}: use fotos em JPEG ou vídeos em MP4/MOV.`); continue; }
      novos.push({ id: crypto.randomUUID(), tipo: t, arquivo, alt: "" });
    }
    adicionar(novos);
  }

  function adicionarLink() {
    const url = link.trim();
    if (!/^https:\/\/\S+$/i.test(url)) return toast.error("Informe um link público começando com https://.");
    const t = tipoDoArquivo(url) ?? (tipo === "REELS" ? "VIDEO" : "IMAGE");
    adicionar([{ id: crypto.randomUUID(), tipo: t, url, alt: "" }]);
    setLink("");
  }

  function montar(midias: MidiaPostagem[], capaCaminho?: string): EntradaPostagem {
    const segundos = Number(capaSegundos.replace(",", "."));
    const opcoes: OpcoesPostagem = {
      colaboradores: colaboradores.split(/[\s,;]+/).filter(Boolean),
      marcacoes: marcacoes.split(/[\s,;]+/).filter(Boolean),
      localId, compartilharNoFeed: noFeed, nomeAudio, geradoPorIa, primeiroComentario, comentariosDesativados: semComentarios,
      ...(capaCaminho ? { capa: { caminho: capaCaminho } } : {}),
      ...(segundos > 0 ? { capaSegundos: segundos } : {}),
      ...(teste ? { teste } : {}),
    };
    return { tipo, legenda, midias, opcoes, agendadoPara: quando === "agendar" && data ? new Date(data).toISOString() : null };
  }

  const enviar = useMutation({
    mutationFn: async () => {
      if (!igId) throw new Error("Conecte o Instagram antes de publicar.");
      if (quando === "agendar" && !data) throw new Error("Escolha a data e o horário do agendamento.");
      // Confere as regras antes de enviar qualquer arquivo.
      normalizarPostagem(montar(itens.map((i) => ({ tipo: i.tipo, alt: i.alt, ...(i.url ? { url: i.url } : { caminho: "pendente" }) }))));
      const enviados: string[] = [];
      const subir = async (arquivo: File, t: TipoMidia) => {
        const p = await preparar({ data: { nome: arquivo.name, tipo: t } });
        const { error } = await supabase.storage.from("instagram-midia")
          .uploadToSignedUrl(p.caminho, p.token, arquivo, { contentType: arquivo.type || (t === "IMAGE" ? "image/jpeg" : "video/mp4") });
        if (error) throw new Error(`Falha ao enviar ${arquivo.name}.`);
        enviados.push(p.caminho);
        return p.caminho;
      };
      try {
        const midias: MidiaPostagem[] = [];
        for (const [n, i] of itens.entries()) {
          setEtapa(`Enviando arquivo ${n + 1} de ${itens.length}…`);
          midias.push({ tipo: i.tipo, alt: i.alt, ...(i.arquivo ? { caminho: await subir(i.arquivo, i.tipo) } : { url: i.url ?? "" }) });
        }
        const capaCaminho = tipo === "REELS" && capa ? await subir(capa, "IMAGE") : undefined;
        setEtapa(quando === "agendar" ? "Salvando o agendamento…" : "Enviando ao Instagram…");
        return await salvar({ data: { igId, ...montar(midias, capaCaminho) } });
      } catch (e) {
        await Promise.all(enviados.map((caminho) => removerArquivo({ data: { caminho } }).catch(() => undefined)));
        throw e;
      }
    },
    onSuccess: (r) => {
      toast.success(r.agendada ? "Publicação agendada." : "Publicação enviada ao Instagram. Acompanhe o andamento na lista abaixo.");
      setItens([]); setCapa(null); setLegenda(""); setPrimeiroComentario(""); setData(""); setQuando("agora");
      void atualizar();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Falha ao salvar a publicação."),
    onSettled: () => setEtapa(""),
  });

  const acao = useMutation({
    mutationFn: (a: { id: string; repetir?: boolean }) => (a.repetir ? repetir({ data: { id: a.id } }) : excluir({ data: { id: a.id } })),
    onSuccess: () => void atualizar(),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível concluir."),
  });

  const ocupado = enviar.isPending;
  const semConta = !ig.verificando && !ig.conexao;
  const limite = painel.data?.limite ?? null;
  const postagens = painel.data?.postagens ?? [];

  return (
    <DashboardShell>
      <div className="flex flex-col gap-[var(--space-6)]">
        <RedesSociaisFaixa navegacao={<InstagramNavegacao />}>
          <div>
            <h1 className="flex items-center gap-[var(--space-3)] text-[length:var(--text-2xl)] font-[number:var(--weight-bold)] text-foreground"><Instagram className="h-[var(--space-6)] w-[var(--space-6)]" aria-hidden="true" />Publicações</h1>
            <p className="mt-[var(--space-1)] text-[length:var(--text-sm)] text-muted-foreground">Instagram</p>
            <SeletorContaInstagram ig={ig} />
          </div>
        </RedesSociaisFaixa>

        {semConta ? <Alert variant="warning"><span>Conecte seu Instagram primeiro para publicar. <Link to="/instagram-configuracoes" className="font-[number:var(--weight-semibold)] underline">Ir para Configurações</Link></span></Alert> : null}
        {painel.data?.ativacaoPendente ? <Alert variant="warning">O agendamento de publicações ainda não foi ativado no banco de dados da conta. Até lá não é possível salvar publicações.</Alert> : null}
        {painel.data?.falha ? <Alert variant="destructive">Não foi possível carregar as publicações. Tente novamente em instantes.</Alert> : null}

        {ig.conexao ? (
          <section aria-labelledby="limite-titulo" className="flex flex-col gap-[var(--space-2)]">
            <h2 id="limite-titulo" className={titulo}>Limite da Meta para @{ig.conexao.username}</h2>
            {limite ? (
              <>
                <Progress value={limite.uso} max={limite.total} aria-label="Publicações usadas no limite da Meta" />
                <p className="text-[length:var(--text-sm)] text-muted-foreground" role="status">
                  {limite.uso} de {limite.total} publicações usadas nas últimas {limite.horas} horas — restam {limite.restantes}. Consultado agora, direto na Meta.
                </p>
                {limite.esgotado ? <Alert variant="warning">O limite da Meta foi atingido. Novas publicações ficam na fila e saem assim que houver vaga.</Alert> : null}
              </>
            ) : (
              <p className="text-[length:var(--text-sm)] text-muted-foreground" role="status">
                {painel.isPending ? "Consultando o limite na Meta…" : "A Meta não informou o limite desta conta agora. O padrão é de 100 publicações a cada 24 horas."}
              </p>
            )}
          </section>
        ) : null}

        <Card>
          <form className="flex flex-col gap-[var(--space-5)]" onSubmit={(e) => { e.preventDefault(); enviar.mutate(); }}>
            <h2 className={titulo}>Nova publicação</h2>

            <div className="flex flex-col gap-[var(--space-2)]">
              <span className={rotulo} id="tipo-rotulo">Formato</span>
              <div role="group" aria-labelledby="tipo-rotulo" className="flex flex-wrap gap-[var(--space-2)]">
                {TIPOS.map((t) => (
                  <Button key={t.tipo} type="button" size="sm" variant={tipo === t.tipo ? "primary" : "outline"} aria-pressed={tipo === t.tipo} disabled={ocupado} onClick={() => trocarTipo(t.tipo)}>
                    <t.icon aria-hidden="true" /> {NOMES_TIPO[t.tipo]}
                  </Button>
                ))}
              </div>
              <p className={dica}>{info?.dica}</p>
            </div>

            <div className="flex flex-col gap-[var(--space-3)]">
              <span className={rotulo}>{multiplo ? `Arquivos (${itens.length} de ${L.carrosselMax})` : "Arquivo"}</span>
              <input ref={seletor} type="file" className="sr-only" tabIndex={-1} aria-label="Escolher arquivos" accept={aceita} multiple={multiplo}
                disabled={ocupado} onChange={(e) => { escolherArquivos(e.target.files); e.target.value = ""; }} />
              <div className="grid gap-[var(--space-2)] sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center">
                <Button type="button" variant="outline" disabled={ocupado} onClick={() => seletor.current?.click()}>
                  <Upload aria-hidden="true" /> {multiplo ? "Adicionar arquivos" : itens.length ? "Trocar arquivo" : "Escolher arquivo"}
                </Button>
                <Input aria-label="Ou cole o link público do arquivo" placeholder="ou cole um link https://" value={link} disabled={ocupado} onChange={(e) => setLink(e.target.value)} />
                <Button type="button" variant="outline" disabled={ocupado || !link.trim()} onClick={adicionarLink}><Link2 aria-hidden="true" /> Usar link</Button>
              </div>
              {itens.length ? (
                <ul className="flex flex-col gap-[var(--space-3)]">
                  {itens.map((i, n) => (
                    <li key={i.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-[var(--space-3)]">
                      {i.tipo === "IMAGE" ? <ImageIcon className="h-[var(--space-5)] w-[var(--space-5)] shrink-0 text-muted-foreground" aria-hidden="true" /> : <Video className="h-[var(--space-5)] w-[var(--space-5)] shrink-0 text-muted-foreground" aria-hidden="true" />}
                      <div className="flex min-w-0 flex-col gap-[var(--space-2)]">
                        <p className="truncate text-[length:var(--text-sm)] text-foreground">{multiplo ? `${n + 1}. ` : ""}{i.arquivo?.name ?? i.url}</p>
                        {rec.alt && i.tipo === "IMAGE" ? (
                          <Input aria-label={`Texto alternativo da imagem ${n + 1}`} placeholder="Texto alternativo (descrição para leitores de tela)" maxLength={L.textoAlternativo}
                            value={i.alt} disabled={ocupado} onChange={(e) => setItens((a) => a.map((x) => (x.id === i.id ? { ...x, alt: e.target.value } : x)))} />
                        ) : null}
                      </div>
                      <Button type="button" variant="ghost" size="icon" aria-label={`Remover ${i.arquivo?.name ?? "arquivo"}`} title="Remover arquivo" disabled={ocupado}
                        onClick={() => setItens((a) => a.filter((x) => x.id !== i.id))}><Trash2 aria-hidden="true" /></Button>
                    </li>
                  ))}
                </ul>
              ) : <p className={dica}>Nenhum arquivo escolhido. Os arquivos ficam guardados só até a publicação sair.</p>}
            </div>

            {rec.legenda ? (
              <Campo id="pub-legenda" nome="Legenda" ajuda={`${contagem.caracteres} de ${L.legenda} caracteres · ${contagem.hashtags} de ${L.hashtags} hashtags · ${contagem.mencoes} de ${L.mencoes} menções com @`}>
                <Textarea id="pub-legenda" rows={5} maxLength={L.legenda} value={legenda} disabled={ocupado} onChange={(e) => setLegenda(e.target.value)} />
              </Campo>
            ) : null}

            <div className="grid gap-[var(--space-4)] sm:grid-cols-2">
              {rec.colaboradores ? (
                <Campo id="pub-colab" nome="Colaboradores" ajuda="Até 3 contas, separadas por vírgula. Cada uma recebe um convite e a publicação aparece no perfil dela depois que aceitar.">
                  <Input id="pub-colab" placeholder="@parceiro, @loja" value={colaboradores} disabled={ocupado} onChange={(e) => setColaboradores(e.target.value)} />
                </Campo>
              ) : null}
              {rec.marcacoes ? (
                <Campo id="pub-marcar" nome="Marcar pessoas" ajuda={tipo === "FOTO" ? "Contas públicas, separadas por vírgula. A marcação fica no centro da foto." : "Contas públicas, separadas por vírgula."}>
                  <Input id="pub-marcar" placeholder="@cliente" value={marcacoes} disabled={ocupado} onChange={(e) => setMarcacoes(e.target.value)} />
                </Campo>
              ) : null}
              {rec.local ? (
                <Campo id="pub-local" nome="Local (opcional)" ajuda="Número (ID) da Página do Facebook do local. A Meta só aceita Páginas que tenham endereço.">
                  <Input id="pub-local" inputMode="numeric" value={localId} disabled={ocupado} onChange={(e) => setLocalId(e.target.value)} />
                </Campo>
              ) : null}
            </div>

            {tipo === "REELS" ? (
              <div className="flex flex-col gap-[var(--space-4)]">
                <h3 className={titulo}>Opções do Reels</h3>
                <div className="grid gap-[var(--space-4)] sm:grid-cols-2">
                  <div className="flex min-w-0 flex-col gap-[var(--space-2)]">
                    <span className={rotulo}>Capa</span>
                    <input ref={seletorCapa} type="file" className="sr-only" tabIndex={-1} aria-label="Escolher capa do Reels" accept="image/jpeg" disabled={ocupado}
                      onChange={(e) => { const f = e.target.files?.[0] ?? null; e.target.value = ""; if (f && f.size > L.imagemBytes) return toast.error("A capa tem limite de 8 MB."); setCapa(f); }} />
                    <div className="flex flex-wrap items-center gap-[var(--space-2)]">
                      <Button type="button" variant="outline" size="sm" disabled={ocupado} onClick={() => seletorCapa.current?.click()}><Upload aria-hidden="true" /> {capa ? "Trocar capa" : "Enviar capa (JPEG)"}</Button>
                      {capa ? <Button type="button" variant="ghost" size="sm" disabled={ocupado} onClick={() => setCapa(null)}>Remover</Button> : null}
                    </div>
                    <p className={dica}>{capa ? capa.name : "Sem capa enviada, o Instagram usa um instante do vídeo."}</p>
                  </div>
                  <Campo id="pub-capa-seg" nome="Instante do vídeo usado como capa (segundos)" ajuda="Usado só quando nenhuma capa é enviada. Em branco, vale o primeiro instante.">
                    <Input id="pub-capa-seg" type="number" min={0} step="0.1" value={capaSegundos} disabled={ocupado || Boolean(capa)} onChange={(e) => setCapaSegundos(e.target.value)} />
                  </Campo>
                  <Campo id="pub-audio" nome="Nome do áudio (opcional)" ajuda="Vale para áudio original e só pode ser definido uma vez.">
                    <Input id="pub-audio" maxLength={L.nomeAudio} value={nomeAudio} disabled={ocupado} onChange={(e) => setNomeAudio(e.target.value)} />
                  </Campo>
                  <Campo id="pub-teste" nome="Reels de teste" ajuda="O Reels de teste aparece primeiro só para quem não segue a conta.">
                    <Select id="pub-teste" value={teste} disabled={ocupado} onChange={(e) => setTeste(e.target.value as typeof teste)}>
                      <option value="">Não, publicar normalmente</option>
                      <option value="MANUAL">Sim, e eu libero para os seguidores pelo aplicativo</option>
                      <option value="SS_PERFORMANCE">Sim, e liberar sozinho se tiver bom desempenho</option>
                    </Select>
                  </Campo>
                </div>
                <Chave id="pub-feed" nome="Mostrar também no feed" ajuda="Desligado, o vídeo aparece apenas na aba Reels." checked={noFeed} onChange={setNoFeed} disabled={ocupado} />
              </div>
            ) : null}

            {rec.comentarios ? (
              <div className="flex flex-col gap-[var(--space-4)]">
                <Campo id="pub-comentario" nome="Primeiro comentário (opcional)" ajuda="Enviado pela sua conta logo depois de publicar. Bom para hashtags extras.">
                  <Textarea id="pub-comentario" rows={2} maxLength={L.primeiroComentario} value={primeiroComentario} disabled={ocupado} onChange={(e) => setPrimeiroComentario(e.target.value)} />
                </Campo>
                <Chave id="pub-sem-comentarios" nome="Desativar comentários" checked={semComentarios} onChange={setSemComentarios} disabled={ocupado} />
                {rec.ia ? <Chave id="pub-ia" nome="Conteúdo criado com IA" ajuda="Mostra no Instagram o aviso de conteúdo feito com inteligência artificial." checked={geradoPorIa} onChange={setGeradoPorIa} disabled={ocupado} /> : null}
              </div>
            ) : null}

            <div className="grid gap-[var(--space-4)] sm:grid-cols-2">
              <Campo id="pub-quando" nome="Quando publicar">
                <Select id="pub-quando" value={quando} disabled={ocupado} onChange={(e) => setQuando(e.target.value as typeof quando)}>
                  <option value="agora">Publicar agora</option>
                  <option value="agendar">Agendar</option>
                </Select>
              </Campo>
              {quando === "agendar" ? (
                <Campo id="pub-data" nome="Data e horário" ajuda="No horário deste aparelho. A publicação sai sozinha, mesmo com o painel fechado.">
                  <Input id="pub-data" type="datetime-local" value={data} disabled={ocupado} onChange={(e) => setData(e.target.value)} />
                </Campo>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-[var(--space-3)]">
              <Button type="submit" disabled={ocupado || !ig.conexao || !itens.length || Boolean(painel.data?.ativacaoPendente)}>
                {quando === "agendar" ? <CalendarClock aria-hidden="true" /> : <Send aria-hidden="true" />}
                {ocupado ? "Enviando…" : quando === "agendar" ? "Agendar publicação" : "Publicar agora"}
              </Button>
              <p role="status" aria-live="polite" className="text-[length:var(--text-sm)] text-muted-foreground">{etapa}</p>
            </div>
          </form>
        </Card>

        <section aria-labelledby="lista-titulo" className="flex flex-col gap-[var(--space-3)]">
          <h2 id="lista-titulo" className={titulo}>Agendadas e publicadas</h2>
          {postagens.length === 0 ? (
            <p className="text-[length:var(--text-sm)] text-muted-foreground" role="status">
              {ig.verificando || (painel.isPending && ig.conexao) ? "Carregando publicações…" : ig.conexao ? "Nenhuma publicação criada por aqui ainda." : "Instagram não conectado."}
            </p>
          ) : null}
          {postagens.map((p) => {
            const andando = EM_ANDAMENTO.includes(p.status);
            return (
              <Card key={p.id}>
                <div className="flex flex-col gap-[var(--space-3)] sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 flex-col gap-[var(--space-2)]">
                    <div className="flex flex-wrap items-center gap-[var(--space-2)]">
                      <Badge variant={p.status === "publicado" ? "success" : p.status === "erro" ? "destructive" : andando ? "warning" : "primary"}>
                        {p.status === "publicado" ? "Publicada" : p.status === "erro" ? "Não publicada" : andando ? "Publicando" : "Agendada"}
                      </Badge>
                      <span className="text-[length:var(--text-sm)] font-[number:var(--weight-medium)] text-foreground">
                        {NOMES_TIPO[p.tipo]}{p.tipo === "CARROSSEL" ? ` · ${p.itens} itens` : ""}
                      </span>
                      <span className="text-[length:var(--text-sm)] text-muted-foreground">
                        {p.publicadoEm ? `Saiu em ${dataHora(p.publicadoEm)}` : `Para ${dataHora(p.agendadoPara)}`}
                      </span>
                    </div>
                    {p.legenda ? <p className="line-clamp-2 text-[length:var(--text-sm)] text-foreground">{p.legenda}</p> : null}
                    {p.colaboradores.length ? <p className={dica}>Colaboradores: {p.colaboradores.map((c) => `@${c}`).join(", ")}</p> : null}
                    {p.erro ? <p className="text-[length:var(--text-sm)] text-destructive" role="alert">{p.erro}</p> : null}
                    {p.aviso ? <p className="text-[length:var(--text-sm)] text-muted-foreground">{p.aviso}</p> : null}
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-[var(--space-2)]">
                    {p.permalink ? <a href={p.permalink} target="_blank" rel="noreferrer" className="ds-button ds-button--sm ds-button--outline">Ver no Instagram</a> : null}
                    {p.status === "erro" ? <Button size="sm" variant="outline" disabled={acao.isPending} onClick={() => acao.mutate({ id: p.id, repetir: true })}>Tentar de novo</Button> : null}
                    {!andando ? (
                      <Button size="sm" variant="ghost" disabled={acao.isPending} onClick={() => acao.mutate({ id: p.id })}>
                        {p.status === "agendado" ? "Cancelar" : "Remover da lista"}
                      </Button>
                    ) : null}
                  </div>
                </div>
              </Card>
            );
          })}
        </section>
      </div>
    </DashboardShell>
  );
}

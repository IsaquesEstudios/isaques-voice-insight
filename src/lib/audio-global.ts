import { useSyncExternalStore } from "react";

// Um único áudio para o painel inteiro: continua tocando ao trocar de conversa ou de página.
type Estado = { src: string | null; titulo: string; tocando: boolean; atual: number; duracao: number; visiveis: number };

let estado: Estado = { src: null, titulo: "", tocando: false, atual: 0, duracao: 0, visiveis: 0 };
const ouvintes = new Set<() => void>();
const montados = new Map<string, number>();
let elemento: HTMLAudioElement | null = null;

function emitir(parcial: Partial<Estado>) {
  estado = { ...estado, ...parcial };
  ouvintes.forEach((o) => o());
}

function audio() {
  if (elemento) return elemento;
  const a = new Audio();
  a.preload = "metadata";
  a.ontimeupdate = () => emitir({ atual: a.currentTime });
  a.ondurationchange = () => emitir({ duracao: Number.isFinite(a.duration) ? a.duration : 0 });
  a.onplay = () => emitir({ tocando: true });
  a.onpause = () => emitir({ tocando: false });
  a.onended = () => emitir({ src: null, tocando: false, atual: 0, duracao: 0 });
  elemento = a;
  return a;
}

export const audioGlobal = {
  async alternar(src: string, titulo = "Áudio") {
    const a = audio();
    if (estado.src !== src) {
      a.src = src;
      emitir({ src, titulo, atual: 0, duracao: 0, visiveis: montados.get(src) ?? 0 });
      await a.play().catch(() => {});
      return;
    }
    if (a.paused) await a.play().catch(() => {});
    else a.pause();
  },
  buscar(src: string, segundos: number) {
    if (estado.src === src && elemento) elemento.currentTime = segundos;
  },
  fechar() {
    if (elemento) {
      elemento.pause();
      elemento.removeAttribute("src");
    }
    emitir({ src: null, tocando: false, atual: 0, duracao: 0 });
  },
  montar(src: string) {
    montados.set(src, (montados.get(src) ?? 0) + 1);
    if (estado.src === src) emitir({ visiveis: montados.get(src) ?? 0 });
    return () => {
      const n = (montados.get(src) ?? 1) - 1;
      if (n <= 0) montados.delete(src);
      else montados.set(src, n);
      if (estado.src === src) emitir({ visiveis: Math.max(n, 0) });
    };
  },
};

const vazio: Estado = { src: null, titulo: "", tocando: false, atual: 0, duracao: 0, visiveis: 0 };

export function useAudioGlobal() {
  return useSyncExternalStore(
    (o) => {
      ouvintes.add(o);
      return () => ouvintes.delete(o);
    },
    () => estado,
    () => vazio,
  );
}

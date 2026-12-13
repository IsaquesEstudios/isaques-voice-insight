import { describe, expect, it } from "bun:test";
import { normalizarPostagem, corpoMidia, corpoCarrossel, situacaoLimite, lerUsuarios } from "./instagram-publicacoes";

const agora = new Date("2026-12-13T12:00:00Z");
const foto = (n = 1) => Array.from({ length: n }, (_, i) => ({ tipo: "IMAGE", caminho: `u/agendadas/${i}.jpg` }));
const base = (extra) => ({ tipo: "FOTO", legenda: "", midias: foto(), opcoes: {}, agendadoPara: null, ...extra });

describe("limites da Meta para publicações", () => {
  it("carrossel exige de 2 a 20 itens", () => {
    expect(() => normalizarPostagem(base({ tipo: "CARROSSEL", midias: foto(1) }), agora)).toThrow("pelo menos 2");
    expect(() => normalizarPostagem(base({ tipo: "CARROSSEL", midias: foto(21) }), agora)).toThrow("no máximo 20");
    expect(normalizarPostagem(base({ tipo: "CARROSSEL", midias: foto(20) }), agora).midias).toHaveLength(20);
  });

  it("legenda aceita até 2200 caracteres, 30 hashtags e 20 menções", () => {
    expect(() => normalizarPostagem(base({ legenda: "a".repeat(2201) }), agora)).toThrow("2200");
    expect(() => normalizarPostagem(base({ legenda: Array.from({ length: 31 }, (_, i) => `#t${i}`).join(" ") }), agora)).toThrow("30 hashtags");
    expect(() => normalizarPostagem(base({ legenda: Array.from({ length: 21 }, (_, i) => `@u${i}`).join(" ") }), agora)).toThrow("20 menções");
  });

  it("aceita até 3 colaboradores", () => {
    expect(() => normalizarPostagem(base({ opcoes: { colaboradores: ["a", "b", "c", "d"] } }), agora)).toThrow("até 3 colaboradores");
    expect(normalizarPostagem(base({ opcoes: { colaboradores: ["@Loja.Parceira", "b", "c"] } }), agora).opcoes.colaboradores).toEqual(["loja.parceira", "b", "c"]);
  });

  it("story não leva legenda, colaboradores nem comentários", () => {
    const s = normalizarPostagem(base({ tipo: "STORY", legenda: "oi", opcoes: { colaboradores: ["a"], primeiroComentario: "x", marcacoes: ["amigo"] } }), agora);
    expect(s.legenda).toBe("");
    expect(s.opcoes).toEqual({ marcacoes: ["amigo"] });
  });

  it("foto precisa de imagem e Reels de vídeo", () => {
    expect(() => normalizarPostagem(base({ tipo: "REELS" }), agora)).toThrow("vídeo");
    expect(() => normalizarPostagem(base({ midias: [{ tipo: "VIDEO", caminho: "u/v.mp4" }] }), agora)).toThrow("JPEG");
  });

  it("agendamento precisa ser no futuro; sem data publica agora", () => {
    expect(() => normalizarPostagem(base({ agendadoPara: "2026-12-13T11:59:00Z" }), agora)).toThrow("futuro");
    expect(normalizarPostagem(base({ agendadoPara: "2026-12-14T09:00:00Z" }), agora).agendadoPara).toBe("2026-12-14T09:00:00.000Z");
    expect(normalizarPostagem(base(), agora).agendadoPara).toBeNull();
  });

  it("recusa nome de usuário inválido", () => {
    expect(() => lerUsuarios("nome com/barra")).toThrow("não é um nome de usuário válido");
  });
});

describe("pedido enviado à Meta", () => {
  it("foto leva legenda, colaboradores, marcação no centro e texto alternativo", () => {
    const p = normalizarPostagem(base({ legenda: "Oi", midias: [{ tipo: "IMAGE", caminho: "u/a.jpg", alt: "Vitrine" }], opcoes: { colaboradores: ["parceiro"], marcacoes: ["cliente"] } }), agora);
    expect(corpoMidia(p, p.midias[0], "https://x/a.jpg")).toEqual({
      image_url: "https://x/a.jpg", alt_text: "Vitrine", caption: "Oi", collaborators: ["parceiro"],
      user_tags: [{ username: "cliente", x: 0.5, y: 0.5 }],
    });
  });

  it("Reels de teste usa capa enviada no lugar do instante do vídeo", () => {
    const p = normalizarPostagem(base({ tipo: "REELS", midias: [{ tipo: "VIDEO", caminho: "u/v.mp4" }], opcoes: { teste: "MANUAL", capaSegundos: 3, compartilharNoFeed: false, nomeAudio: "Som" } }), agora);
    expect(corpoMidia(p, p.midias[0], "https://x/v.mp4")).toEqual({
      video_url: "https://x/v.mp4", media_type: "REELS", share_to_feed: false, thumb_offset: 3000, audio_name: "Som",
      trial_params: { graduation_strategy: "MANUAL" },
    });
    expect(corpoMidia(p, p.midias[0], "https://x/v.mp4", "https://x/c.jpg")["cover_url"]).toBe("https://x/c.jpg");
    expect(corpoMidia(p, p.midias[0], "https://x/v.mp4", "https://x/c.jpg")["thumb_offset"]).toBeUndefined();
  });

  it("itens do carrossel não levam legenda; o contêiner leva", () => {
    const p = normalizarPostagem(base({ tipo: "CARROSSEL", legenda: "Coleção", midias: [...foto(1), { tipo: "VIDEO", caminho: "u/v.mp4" }], opcoes: { colaboradores: ["a"] } }), agora);
    expect(corpoMidia(p, p.midias[1], "https://x/v.mp4")).toEqual({ video_url: "https://x/v.mp4", is_carousel_item: true, media_type: "VIDEO" });
    expect(corpoCarrossel(p, ["1", "2"])).toEqual({ media_type: "CAROUSEL", children: "1,2", caption: "Coleção", collaborators: ["a"] });
  });

  it("story usa o tipo STORIES", () => {
    const p = normalizarPostagem(base({ tipo: "STORY" }), agora);
    expect(corpoMidia(p, p.midias[0], "https://x/a.jpg")).toEqual({ image_url: "https://x/a.jpg", media_type: "STORIES" });
  });
});

describe("limite diário consultado na Meta", () => {
  it("calcula o restante e avisa quando esgota", () => {
    expect(situacaoLimite(2, 100)).toEqual({ uso: 2, total: 100, restantes: 98, esgotado: false, percentual: 2 });
    expect(situacaoLimite(100, 100).esgotado).toBe(true);
  });
});

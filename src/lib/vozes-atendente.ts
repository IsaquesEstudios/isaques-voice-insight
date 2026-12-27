// Vozes da Recepcionista IA e o preço do minuto de ligação de cada grupo (milionésimos de real).
// O id é o que o atendente entende: marca/modelo:voz, do LiveKit Inference.

export type GrupoVoz = "economica" | "intermediaria" | "premium";
export type Voz = { id: string; nome: string; marca: string; genero: "feminina" | "masculina"; descricao: string; grupo: GrupoVoz; amostra: string };

export const GRUPOS_VOZ: Record<GrupoVoz, { nome: string; preco: number }> = {
  economica: { nome: "Econômicas", preco: 300_000 },
  intermediaria: { nome: "Intermediárias", preco: 350_000 },
  premium: { nome: "Premium", preco: 450_000 },
};

export const VOZES: readonly Voz[] = [
  { id: "inworld/inworld-tts-2-flash:Maitê", nome: "Maitê", marca: "Inworld Flash", genero: "feminina", descricao: "Versão econômica", grupo: "economica", amostra: "/vozes/inworld-flash-maite.mp3" },
  { id: "inworld/inworld-tts-2-flash:Heitor", nome: "Heitor", marca: "Inworld Flash", genero: "masculina", descricao: "Versão econômica", grupo: "economica", amostra: "/vozes/inworld-flash-heitor.mp3" },
  { id: "xai/tts-1:ara", nome: "Ara", marca: "xAI", genero: "feminina", descricao: "Calorosa e amigável", grupo: "economica", amostra: "/vozes/xai-ara.mp3" },
  { id: "xai/tts-1:carina", nome: "Carina", marca: "xAI", genero: "feminina", descricao: "Suave e empática", grupo: "economica", amostra: "/vozes/xai-carina.mp3" },
  { id: "xai/tts-1:rex", nome: "Rex", marca: "xAI", genero: "masculina", descricao: "Confiante e clara", grupo: "economica", amostra: "/vozes/xai-rex.mp3" },
  { id: "xai/tts-1:sal", nome: "Sal", marca: "xAI", genero: "masculina", descricao: "Suave e equilibrada", grupo: "economica", amostra: "/vozes/xai-sal.mp3" },
  { id: "inworld/inworld-tts-2:Maitê", nome: "Maitê", marca: "Inworld", genero: "feminina", descricao: "Natural, qualidade maior", grupo: "intermediaria", amostra: "/vozes/inworld-maite.mp3" },
  { id: "inworld/inworld-tts-2:Heitor", nome: "Heitor", marca: "Inworld", genero: "masculina", descricao: "Natural, qualidade maior", grupo: "intermediaria", amostra: "/vozes/inworld-heitor.mp3" },
  { id: "gradium/default:uCqxlQCKi8sPHwG2", nome: "Bianca", marca: "Gradium", genero: "feminina", descricao: "Acolhedora, voz de recepcionista", grupo: "premium", amostra: "/vozes/gradium-bianca.mp3" },
  { id: "gradium/default:6k6cRt7QJfm5ChrH", nome: "Rafaela", marca: "Gradium", genero: "feminina", descricao: "Jovem, clara e alegre", grupo: "premium", amostra: "/vozes/gradium-rafaela.mp3" },
  { id: "gradium/default:KgC2Nqnjj48NUiyV", nome: "Manuela-Lu", marca: "Gradium", genero: "feminina", descricao: "Jovem, doce e muito animada", grupo: "premium", amostra: "/vozes/gradium-manuela-lu.mp3" },
  { id: "gradium/default:CtNvKUUMrx1h56ih", nome: "Isadora", marca: "Gradium", genero: "feminina", descricao: "Jovem, leve e direta", grupo: "premium", amostra: "/vozes/gradium-isadora.mp3" },
  { id: "gradium/default:E8Zwjozrxupd4iQD", nome: "Beatriz", marca: "Gradium", genero: "feminina", descricao: "Jovem, confiante e simpática", grupo: "premium", amostra: "/vozes/gradium-beatriz.mp3" },
  { id: "gradium/default:tXWo4c98nxaWVp05", nome: "Raquel", marca: "Gradium", genero: "feminina", descricao: "Grave e tranquila", grupo: "premium", amostra: "/vozes/gradium-raquel.mp3" },
  { id: "gradium/default:PFqBlOXTW2ah2iBK", nome: "Tainá", marca: "Gradium", genero: "feminina", descricao: "Marcante e brincalhona", grupo: "premium", amostra: "/vozes/gradium-taina.mp3" },
  { id: "gradium/default:AByHrwi1S-yLzW-s", nome: "Mateus", marca: "Gradium", genero: "masculina", descricao: "Clara e receptiva", grupo: "premium", amostra: "/vozes/gradium-mateus.mp3" },
  { id: "gradium/default:ZZBDmAcLvpNP7vT0", nome: "Renan", marca: "Gradium", genero: "masculina", descricao: "Grave, calma e direta", grupo: "premium", amostra: "/vozes/gradium-renan.mp3" },
  { id: "gradium/default:NuUr_x5V90hSHzCJ", nome: "Davi", marca: "Gradium", genero: "masculina", descricao: "Confiante e animada", grupo: "premium", amostra: "/vozes/gradium-davi.mp3" },
  { id: "gradium/default:Qit9Oc9fEO9yXsVw", nome: "Caio", marca: "Gradium", genero: "masculina", descricao: "Atenciosa e objetiva", grupo: "premium", amostra: "/vozes/gradium-caio.mp3" },
  { id: "gradium/default:SYM2W4esagvueX6g", nome: "Murilo", marca: "Gradium", genero: "masculina", descricao: "Grave e firme", grupo: "premium", amostra: "/vozes/gradium-murilo.mp3" },
  { id: "gradium/default:l9cl5cv67nU7byN6", nome: "Caetano", marca: "Gradium", genero: "masculina", descricao: "Enérgica e rápida", grupo: "premium", amostra: "/vozes/gradium-caetano.mp3" },
  { id: "rime/coda:alzira", nome: "Alzira", marca: "Rime", genero: "feminina", descricao: "Tranquila e equilibrada", grupo: "premium", amostra: "/vozes/rime-alzira.mp3" },
  { id: "rime/coda:baltasar", nome: "Baltasar", marca: "Rime", genero: "feminina", descricao: "Calma e estável", grupo: "premium", amostra: "/vozes/rime-baltasar.mp3" },
  { id: "rime/coda:celso", nome: "Celso", marca: "Rime", genero: "masculina", descricao: "Calma, sem pressa", grupo: "premium", amostra: "/vozes/rime-celso.mp3" },
  { id: "rime/coda:isadora", nome: "Isadora", marca: "Rime", genero: "feminina", descricao: "Acolhedora e calma", grupo: "premium", amostra: "/vozes/rime-isadora.mp3" },
  { id: "rime/coda:lucia", nome: "Lucia", marca: "Rime", genero: "feminina", descricao: "Acolhedora e amigável", grupo: "premium", amostra: "/vozes/rime-lucia.mp3" },
  { id: "rime/coda:sol", nome: "Sol", marca: "Rime", genero: "feminina", descricao: "Serena e profissional", grupo: "premium", amostra: "/vozes/rime-sol.mp3" },
  { id: "rime/coda:estela", nome: "Estela", marca: "Rime", genero: "feminina", descricao: "Acolhedora e calma", grupo: "premium", amostra: "/vozes/rime-estela.mp3" },
  { id: "rime/coda:rio", nome: "Rio", marca: "Rime", genero: "feminina", descricao: "Viva e calorosa", grupo: "premium", amostra: "/vozes/rime-rio.mp3" },
];

/** Voz que o atendente usa quando a linha não tem uma escolhida. */
export const VOZ_PADRAO = "gradium/default:uCqxlQCKi8sPHwG2";

export const vozDaLista = (id: string | null | undefined) => VOZES.find((v) => v.id === id?.trim());
/** A voz que vai atender: vazia ou fora da lista vira a padrão. */
export const vozDoAtendente = (id: string | null | undefined): Voz => vozDaLista(id) ?? vozDaLista(VOZ_PADRAO)!;
export const precoDaVoz = (id: string | null | undefined) => GRUPOS_VOZ[vozDoAtendente(id).grupo].preco;

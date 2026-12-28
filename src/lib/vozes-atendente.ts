// Vozes da IA nas ligações e o preço do minuto (milionésimos de real).
// O id é o que o atendente entende: google/modelo:Voz.

export type Voz = { id: string; nome: string; genero: "feminina" | "masculina"; descricao: string };

/** Minuto de ligação recebida pela IA. Toda voz custa o mesmo. */
export const PRECO_VOZ = 300_000;

const voz = (nome: string, genero: Voz["genero"], descricao: string): Voz => ({ id: `google/gemini-live-1:${nome}`, nome, genero, descricao });
export const VOZES: readonly Voz[] = [
  voz("Aoede", "feminina", "Leve"),
  voz("Achernar", "feminina", "Suave"),
  voz("Autonoe", "feminina", "Viva"),
  voz("Callirrhoe", "feminina", "Tranquila"),
  voz("Despina", "feminina", "Macia"),
  voz("Erinome", "feminina", "Clara"),
  voz("Gacrux", "feminina", "Madura"),
  voz("Kore", "feminina", "Firme"),
  voz("Laomedeia", "feminina", "Animada"),
  voz("Leda", "feminina", "Jovem"),
  voz("Pulcherrima", "feminina", "Direta"),
  voz("Sulafat", "feminina", "Calorosa"),
  voz("Vindemiatrix", "feminina", "Gentil"),
  voz("Zephyr", "feminina", "Brilhante"),
  voz("Achird", "masculina", "Amigável"),
  voz("Algenib", "masculina", "Rouca"),
  voz("Algieba", "masculina", "Macia"),
  voz("Alnilam", "masculina", "Firme"),
  voz("Charon", "masculina", "Informativa"),
  voz("Enceladus", "masculina", "Sussurrada"),
  voz("Fenrir", "masculina", "Empolgada"),
  voz("Iapetus", "masculina", "Clara"),
  voz("Orus", "masculina", "Firme"),
  voz("Puck", "masculina", "Animada"),
  voz("Rasalgethi", "masculina", "Informativa"),
  voz("Sadachbia", "masculina", "Viva"),
  voz("Sadaltager", "masculina", "Entendida"),
  voz("Schedar", "masculina", "Equilibrada"),
  voz("Umbriel", "masculina", "Tranquila"),
  voz("Zubenelgenubi", "masculina", "Informal"),
];

/** Voz usada quando nenhuma foi escolhida. */
export const VOZ_PADRAO = "google/gemini-live-1:Aoede";

export const vozDaLista = (id: string | null | undefined) => VOZES.find((v) => v.id === id?.trim());
/** A voz que vai falar: vazia ou fora da lista vira a padrão. */
export const vozDoAtendente = (id: string | null | undefined): Voz => vozDaLista(id) ?? vozDaLista(VOZ_PADRAO)!;
export const precoDaVoz = (_id?: string | null) => PRECO_VOZ;

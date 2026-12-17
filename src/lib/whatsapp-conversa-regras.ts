export type FiltroConversa = "todos" | "ia" | "pendente";

/** Telefones são pesquisados pelos dígitos, sem misturar nomes ou etiquetas numéricas. */
export function normalizarBuscaConversa(busca?: string | null) {
  const entrada = busca?.trim() ?? "";
  const telefone = /^[+\d\s().-]+$/.test(entrada) ? entrada.replace(/\D/g, "") : "";
  const termo = entrada.replace(/[,()%*\\"]/g, " ").trim();
  return { termo, telefone };
}

export function mimeArquivoWhatsapp(nome: string, mime: string) {
  if (mime && mime !== "application/octet-stream") return mime;
  const porExtensao: Record<string, string> = {
    pdf: "application/pdf", txt: "text/plain", doc: "application/msword",
    xls: "application/vnd.ms-excel", ppt: "application/vnd.ms-powerpoint",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  };
  return porExtensao[nome.split(".").pop()?.toLowerCase() ?? ""] ?? mime;
}

export function correspondeFiltroConversa(filtro: FiltroConversa, temIa: boolean, manual: boolean, finalizada = false) {
  const iaAtiva = temIa && !manual;
  return filtro === "todos" || (filtro === "ia" ? iaAtiva : !iaAtiva && !finalizada);
}

export function validarArquivoWhatsapp(tipo: "image" | "audio" | "document", mime: string, tamanho: number) {
  const limite = (tipo === "image" ? 5 : 16) * 1024 * 1024;
  if (tamanho === 0) throw new Error("O arquivo está vazio. Selecione outro arquivo.");
  if (tamanho > limite) {
    throw new Error(tipo === "document"
      ? "Este arquivo ultrapassa o limite de envio de 16 MB da plataforma. A API do WhatsApp aceita documentos de até 100 MB, mas este envio está limitado a 16 MB. Reduza o arquivo e tente novamente."
      : `O WhatsApp aceita ${tipo === "image" ? "imagens de até 5 MB" : "áudios de até 16 MB"}. Reduza o arquivo e tente novamente.`);
  }
  const formatos = tipo === "image" ? ["image/jpeg", "image/png"] : tipo === "audio"
    ? ["audio/aac", "audio/mp4", "audio/mpeg", "audio/amr", "audio/ogg"]
    : ["text/plain", "application/pdf", "application/msword", "application/vnd.ms-excel", "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.openxmlformats-officedocument.presentationml.presentation"];
  if (!formatos.includes(mime.split(";")[0]?.trim() ?? "")) {
    throw new Error(tipo === "document"
      ? "O WhatsApp não aceita este formato como documento. Envie PDF, TXT, Word, Excel ou PowerPoint."
      : `Formato de ${tipo === "image" ? "imagem" : "áudio"} não aceito pelo WhatsApp. ${tipo === "image" ? "Use JPEG ou PNG." : "Use AAC, MP4, MP3, AMR ou OGG com codec Opus."}`);
  }
}

export function motivoErroArquivoWhatsapp(mensagem: string) {
  if (/413|payload too large|request.*too large/i.test(mensagem)) return "O envio excedeu o tamanho aceito pelo servidor. Reduza o arquivo e tente novamente.";
  if (/failed to fetch|network|fetch failed/i.test(mensagem)) return "A conexão foi interrompida durante o envio. Verifique sua internet e tente novamente.";
  return mensagem || "Não foi possível enviar o arquivo. Tente novamente em alguns instantes.";
}
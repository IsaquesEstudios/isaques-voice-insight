// Compra de números na Telnyx: busca, documentos, pedido, ativação no LiveKit e devolução.
// Cada passo grava o que já foi feito, então repetir a rotina nunca compra nem cobra duas vezes.
import { chamarLivekitSip, getLivekitEnv } from "./livekit.server";
import { bancoVoz, chamarBanco, vendaDeNumerosAtiva } from "./voz.server";
import { DOCUMENTOS } from "./voz-numero";

const HOST = "sip.telnyx.com";
/** Marca, na lista de linhas, os números comprados no painel. A senha verdadeira nunca vai para essa tabela. */
export const USUARIO_LINHA_PAINEL = "painel-omniasyn";
/** Números "especiais" custam mais que a mensalidade cobrada: não entram na lista. */
const CUSTO_MAXIMO_USD = 5;
/** Usados até a primeira conferência diária do estoque. */
const DDDS_INICIAIS = ["11", "21", "27", "31", "41", "48", "51", "62", "81", "85"];
const TODOS_DDDS = "11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99".split(" ");

/** Exigências da operadora para número fixo do Brasil. */
const EXIGENCIA = {
  residencia: "0ba49bfa-8a0b-4e38-95ba-f1291507fad4",
  cartao_cnpj: "1b543072-47c2-4cc9-be25-d003dd9a8f95",
  identidade: "700349ef-5a32-4d48-8383-96c0b7982678",
  contato: "2708e569-696a-4fc7-9305-5fdb3eb9c7dd",
  cpf: "939ec88b-f615-49bb-a3b6-c725457cd538",
  endereco: "b0075437-6966-4c79-ae8d-39e981e55ac7",
} as const;
const NOME_EXIGENCIA: Record<string, string> = {
  [EXIGENCIA.residencia]: "comprovante de endereço", [EXIGENCIA.cartao_cnpj]: "cartão CNPJ", [EXIGENCIA.identidade]: "documento com foto",
  [EXIGENCIA.contato]: "nome e telefone de contato", [EXIGENCIA.cpf]: "CPF", [EXIGENCIA.endereco]: "endereço",
};

/** O que conferir quando a operadora recusa cada item: ela só informa qual foi, não o motivo. */
const COMO_CORRIGIR: Record<string, string> = {
  [EXIGENCIA.residencia]: "precisa mostrar nome, rua, número, CEP e cidade, e ter menos de 3 meses",
  [EXIGENCIA.cartao_cnpj]: "baixe o atual no site da Receita Federal, com situação ATIVA e a mesma razão social do pedido",
  [EXIGENCIA.identidade]: "envie RG, CNH ou passaporte nítido, colorido e dentro da validade",
  [EXIGENCIA.contato]: "informe o nome completo e um telefone com DDD",
  [EXIGENCIA.cpf]: "confira o número e se é da mesma pessoa do documento",
  [EXIGENCIA.endereco]: "informe rua, número, CEP e cidade iguais aos do comprovante",
};
/** Exigências que não valem para este tipo de titular. */
const NAO_SE_APLICA: Record<"pf" | "pj", string[]> = { pf: [EXIGENCIA.cartao_cnpj], pj: [EXIGENCIA.identidade, EXIGENCIA.cpf] };

/** A operadora exige um arquivo em todos os campos: nos que não valem para o titular vai uma folha dizendo isso. */
export function folhaNaoSeAplica(pessoa: "pf" | "pj"): string {
  const linhas = pessoa === "pf"
    ? ["NOT APPLICABLE - Business Use Only requirement", "The end user of this order is an individual, not a business.", "Please refer to the CPF and the photo ID submitted with this order."]
    : ["NOT APPLICABLE - Personal Use Only requirement", "The end user of this order is a business, not an individual.", "Please refer to the Cartao CNPJ submitted with this order."];
  const texto = `BT /F1 14 Tf 60 760 Td 24 TL ${linhas.map((l) => `(${l}) Tj T*`).join(" ")} ET`;
  const objetos = [
    "<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${texto.length} >>\nstream\n${texto}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const posicoes = objetos.map((o, i) => { const em = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return em; });
  const indice = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${posicoes.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${indice}\n%%EOF\n`;
  return btoa(pdf);
}

type Json = Record<string, unknown>;
class ErroTelnyx extends Error { constructor(public status: number, mensagem: string) { super(mensagem); } }

async function telnyx(metodo: "GET" | "POST" | "PATCH" | "DELETE", caminho: string, corpo?: unknown): Promise<Json> {
  const res = await fetch(`https://api.telnyx.com/v2${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${process.env["TELNYX_API_KEY"] ?? ""}`, Accept: "application/json", ...(corpo ? { "Content-Type": "application/json" } : {}) },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    signal: AbortSignal.timeout(25_000),
  });
  const json = (await res.json().catch(() => ({}))) as Json;
  if (!res.ok) {
    const e = (json["errors"] as { code?: string; title?: string; detail?: string }[] | undefined)?.[0];
    throw new ErroTelnyx(res.status, `Telnyx ${res.status} em ${caminho.split("?")[0]}: ${[e?.code, e?.title, e?.detail].filter(Boolean).join(" · ").slice(0, 300)}`);
  }
  return json;
}
const lista = (j: Json) => (Array.isArray(j["data"]) ? j["data"] : []) as Json[];
const objeto = (j: Json) => (j["data"] ?? {}) as Json;
const filtro = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => `filter${k}=${encodeURIComponent(v)}`).join("&");

/** Números fixos à venda agora neste DDD. */
export async function numerosDisponiveis(ddd: string, limite = 12): Promise<string[]> {
  const r = await telnyx("GET", `/available_phone_numbers?${filtro({ "[country_code]": "BR", "[phone_number_type]": "local", "[national_destination_code]": ddd, "[features][]": "voice", "[limit]": String(limite) })}`);
  return lista(r).filter((n) => {
    const c = (n["cost_information"] ?? {}) as Json;
    return c["currency"] === "USD" && Number(c["monthly_cost"]) <= CUSTO_MAXIMO_USD && Number(c["upfront_cost"]) <= CUSTO_MAXIMO_USD;
  }).map((n) => String(n["phone_number"])).filter((n) => new RegExp(`^\\+55${ddd}[2-5]\\d{7}$`).test(n));
}

type Operadora = { conexao_id: string | null; acesso_cifrado: string | null; saldo: number | null; saldo_em: string | null; ddds: string[]; ddds_em: string | null };
async function lerOperadora(): Promise<Operadora> {
  const { data, error } = await (await bancoVoz()).from("voz_operadora").select("conexao_id, acesso_cifrado, saldo, saldo_em, ddds, ddds_em").eq("id", 1).maybeSingle();
  if (error || !data) throw new Error("Configuração da operadora indisponível.");
  return data as Operadora;
}
async function gravarOperadora(valores: Json) {
  const { error } = await (await bancoVoz()).from("voz_operadora").update(valores).eq("id", 1);
  if (error) throw new Error(`voz_operadora: ${error.message}`);
}
export async function dddsComEstoque(): Promise<string[]> {
  const { ddds } = await lerOperadora();
  return ddds.length ? ddds : DDDS_INICIAIS;
}

const aleatorio = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");

/** Conexão entre a Telnyx e o LiveKit, montada sozinha na primeira compra. Os dados de acesso ficam cifrados. */
async function conexao(): Promise<{ id: string; usuario: string; senha: string }> {
  const { decryptApiKey, encryptApiKey } = await import("./whatsapp-ai.server");
  const atual = await lerOperadora();
  if (atual.conexao_id && atual.acesso_cifrado) return { id: atual.conexao_id, ...(JSON.parse(await decryptApiKey(atual.acesso_cifrado)) as { usuario: string; senha: string }) };
  if (!(await chamarBanco<boolean>("voz_montar_conexao", {}))) throw new Error("A conexão com a operadora está sendo preparada.");

  const perfil = lista(await telnyx("GET", "/outbound_voice_profiles?page[size]=50"))
    .find((p) => p["enabled"] !== false && ((p["whitelisted_destinations"] ?? []) as string[]).includes("BR"));
  if (!perfil) throw new Error("Nenhum perfil de saída da Telnyx libera ligações para o Brasil.");
  const NOME = "omniasyn-livekit";
  const existente = lista(await telnyx("GET", `/fqdn_connections?${filtro({ "[connection_name][contains]": NOME })}`)).find((c) => c["connection_name"] === NOME);
  const acesso = { usuario: `omniasyn${aleatorio(12)}`, senha: aleatorio(32) };
  const id = String((existente ?? objeto(await telnyx("POST", "/fqdn_connections", {
    active: true, connection_name: NOME, anchorsite_override: "Latency", transport_protocol: "TCP",
    user_name: acesso.usuario, password: acesso.senha,
    inbound: { ani_number_format: "+E.164", dnis_number_format: "+e164" },
    outbound: { outbound_voice_profile_id: String(perfil["id"]), localization: "BR" },
  })))["id"] ?? "");
  if (!id) throw new Error("A Telnyx não devolveu a conexão criada.");
  await telnyx("PATCH", `/fqdn_connections/${id}/fqdn_authentication`, { user_name: acesso.usuario, password: acesso.senha, fqdn_outbound_authentication: "credential-authentication" });
  const endereco = process.env["LIVEKIT_SIP_ENDPOINT"]!.trim().replace(/^sip:/, "");
  if (!lista(await telnyx("GET", `/fqdns?${filtro({ "[connection_id]": id })}`)).some((f) => f["fqdn"] === endereco))
    await telnyx("POST", "/fqdns", { connection_id: id, fqdn: endereco, port: 5060, dns_record_type: "a" });
  await gravarOperadora({ conexao_id: id, acesso_cifrado: await encryptApiKey(JSON.stringify(acesso)) });
  return { id, ...acesso };
}

type Pedido = { id: string; user_id: string; ddd: string; status: string; numero: string | null; dados_cifrados: string; escolhido: string | null; requisitos_id: string | null; requisitos_em: string | null; pedido_id: string | null; operadora_id: string | null; criado_em: string };
type Titular = { pessoa: "pf" | "pj"; nome: string; razaoSocial: string; documento: string; telefone: string; cep: string; endereco: string; casa?: string; cidade: string; uf: string };

async function gravar(id: string, valores: Json) {
  const { error } = await (await bancoVoz()).from("voz_numeros").update(valores).eq("id", id);
  if (error) throw new Error(`voz_numeros: ${error.message}`);
}
const recusar = (id: string, motivo: string) => chamarBanco<string>("voz_resolver_numero", { p_id: id, p_motivo: motivo });

/** Envia endereço e documentos do titular e devolve o conjunto de exigências preenchido. */
async function enviarExigencias(n: Pedido): Promise<string> {
  const { decryptApiKey } = await import("./whatsapp-ai.server");
  const t = JSON.parse(await decryptApiKey(n.dados_cifrados)) as Titular;
  const { data, error } = await (await bancoVoz()).from("voz_documentos").select("tipo, mime, conteudo_cifrado").eq("numero_id", n.id);
  if (error) throw new Error(`voz_documentos: ${error.message}`);
  const docs = (data ?? []) as { tipo: string; mime: string; conteudo_cifrado: string }[];

  const grupo = objeto(await telnyx("POST", "/requirement_groups", { country_code: "BR", phone_number_type: "local", action: "ordering", end_user_type: t.pessoa === "pf" ? "individual" : "company", customer_reference: n.id }));
  const pedidas = ((grupo["regulatory_requirements"] ?? []) as Json[]).map((r) => String(r["requirement_id"]));
  const novas = pedidas.filter((r) => !(r in NOME_EXIGENCIA));
  if (!grupo["id"] || !pedidas.length || novas.length) throw new Error(`A operadora mudou as exigências do Brasil: ${novas.join(", ") || "lista vazia"}.`);

  const [primeiro, ...resto] = t.nome.split(/\s+/);
  const endereco = objeto(await telnyx("POST", "/addresses", {
    customer_reference: n.id, ...(t.pessoa === "pj" ? { business_name: t.razaoSocial } : { first_name: primeiro, last_name: resto.join(" ") || primeiro }),
    phone_number: `+55${t.telefone}`, street_address: !t.casa || t.endereco.endsWith(`, ${t.casa}`) ? t.endereco : `${t.endereco}, ${t.casa}`, locality: t.cidade, administrative_area: t.uf, postal_code: t.cep, country_code: "BR",
    // A conferência automática é para chamadas de emergência dos EUA; quem confere o endereço aqui é a análise.
    address_book: false, validate_address: false,
  }));
  const enviados: Record<string, string> = {};
  for (const [tipo] of DOCUMENTOS[t.pessoa]) {
    const d = docs.find((x) => x.tipo === tipo);
    if (!d) throw new Error(`Documento ausente: ${tipo}.`);
    enviados[tipo] = String(objeto(await telnyx("POST", "/documents", { file: await decryptApiKey(d.conteudo_cifrado), filename: `${tipo}.${d.mime.split("/")[1]}`, customer_reference: n.id }))["id"]);
  }
  const folha = String(objeto(await telnyx("POST", "/documents", { file: folhaNaoSeAplica(t.pessoa), filename: "not-applicable.pdf", customer_reference: n.id }))["id"]);
  const valores: Record<string, string> = {
    [EXIGENCIA.residencia]: enviados["residencia"]!, [EXIGENCIA.identidade]: enviados["identidade"] ?? folha, [EXIGENCIA.cartao_cnpj]: enviados["cartao_cnpj"] ?? folha,
    [EXIGENCIA.contato]: `Contact: ${t.nome} | Business: ${t.pessoa === "pj" ? t.razaoSocial : "N/A"} | Phone: +55${t.telefone}`,
    [EXIGENCIA.cpf]: t.pessoa === "pf" ? t.documento : "N/A", [EXIGENCIA.endereco]: String(endereco["id"]),
  };
  await telnyx("PATCH", `/requirement_groups/${String(grupo["id"])}`, { regulatory_requirements: pedidas.map((r) => ({ requirement_id: r, field_value: valores[r] })) });
  return String(grupo["id"]);
}

async function apagarDocumentos(id: string) {
  const { error } = await (await bancoVoz()).from("voz_documentos").delete().eq("numero_id", id);
  if (error) console.error("voz documentos", error.message);
}

/** Número ativo na operadora: cria a saída no LiveKit, cadastra a linha do cliente e libera o uso. */
async function ativar(n: Pedido, numero: string) {
  const acesso = await conexao();
  const tel = lista(await telnyx("GET", `/phone_numbers?${filtro({ "[phone_number]": numero })}`)).find((x) => x["phone_number"] === numero);
  if (!tel) throw new Error("O número ainda não apareceu na conta da operadora.");
  const operadoraId = String(tel["id"]);
  if (String(tel["connection_id"] ?? "") !== acesso.id) await telnyx("PATCH", `/phone_numbers/${operadoraId}`, { connection_id: acesso.id });
  await gravar(n.id, { operadora_id: operadoraId });

  const env = getLivekitEnv();
  const nome = `omniasyn-saida-${n.id}`;
  const troncos = ((await chamarLivekitSip(env, "ListSIPOutboundTrunk", {}))["items"] ?? []) as Json[];
  const tronco = String((troncos.find((x) => x["name"] === nome) ?? (await chamarLivekitSip(env, "CreateSIPOutboundTrunk", {
    // O usuário vai já no primeiro aviso da ligação: sem isso a Telnyx pode confundir com a conta de outra empresa.
    trunk: { name: nome, address: HOST, numbers: [numero], auth_username: acesso.usuario, auth_password: acesso.senha, headers: { "X-Telnyx-Username": acesso.usuario } },
  })))["sip_trunk_id"] ?? "");
  if (!tronco) throw new Error("O LiveKit não devolveu o tronco de saída.");

  const banco = await bancoVoz();
  const linha = { user_id: n.user_id, telefone_associado: numero, nome_identificacao: "Número Omniasyn", sip_host: HOST, sip_usuario: USUARIO_LINHA_PAINEL, sip_senha: "", livekit_trunk_id: tronco, sip_trunk_id: tronco };
  const { data, error } = await banco.from("configuracoes_sip").select("id").eq("user_id", n.user_id).eq("telefone_associado", numero).limit(1);
  if (error) throw new Error(`linha: ${error.message}`);
  const { error: falha } = data?.length ? await banco.from("configuracoes_sip").update(linha).eq("id", data[0].id) : await banco.from("configuracoes_sip").insert(linha);
  if (falha) throw new Error(`linha: ${falha.message}`);
  const r = await chamarBanco<string>("voz_resolver_numero", { p_id: n.id, p_numero: numero });
  if (r !== "ativo") throw new Error(`Número não ativado: ${r}.`);
}

async function comprar(n: Pedido) {
  // Um pedido enviado sem resposta (queda de rede) é encontrado aqui em vez de comprado de novo.
  let pedido = lista(await telnyx("GET", `/number_orders?${filtro({ "[customer_reference]": n.id })}`)).find((p) => p["customer_reference"] === n.id);
  if (!pedido) {
    if (Date.now() - new Date(n.criado_em).getTime() > 5 * 86_400_000) return void (await recusar(n.id, "Não foi possível concluir a compra na operadora. O valor voltou para o saldo."));
    let requisitos = n.requisitos_id;
    if (!requisitos) {
      requisitos = await enviarExigencias(n);
      await gravar(n.id, { requisitos_id: requisitos, requisitos_em: new Date().toISOString() });
    }
    const { id: conexaoId } = await conexao();
    const livres = await numerosDisponiveis(n.ddd, 50);
    const numero = n.escolhido && livres.includes(n.escolhido) ? n.escolhido : livres[0];
    if (!numero) throw new Error(`Sem números no DDD ${n.ddd}.`);
    pedido = objeto(await telnyx("POST", "/number_orders", { phone_numbers: [{ phone_number: numero, requirement_group_id: requisitos }], connection_id: conexaoId, customer_reference: n.id }));
  }
  if (!pedido["id"]) throw new Error("A operadora não devolveu o pedido.");
  const pedida = ((pedido["phone_numbers"] ?? []) as Json[])[0]?.["phone_number"];
  await gravar(n.id, { pedido_id: String(pedido["id"]), ...(pedida ? { escolhido: String(pedida) } : {}) });
  await apagarDocumentos(n.id);
}

async function acompanharPedido(n: Pedido) {
  const pedido = objeto(await telnyx("GET", `/number_orders/${n.pedido_id}`));
  const status = String(pedido["status"] ?? "");
  const tel = ((pedido["phone_numbers"] ?? []) as Json[])[0] ?? {};
  if (status === "success") return ativar(n, String(tel["phone_number"] ?? ""));
  if (["failure", "cancelled", "deleted"].includes(status)) return void (await recusar(n.id, "A operadora não concluiu o pedido. O valor voltou para o saldo."));
  if (status !== "pending") throw new Error(`Situação desconhecida do pedido: ${status || "vazia"}.`);
  if (n.status === "correcao") return;
  if (!n.requisitos_id) {
    const requisitos = await enviarExigencias(n);
    for (const sub of (pedido["sub_number_orders_ids"] ?? []) as string[]) await telnyx("POST", `/sub_number_orders/${sub}/requirement_group`, { requirement_group_id: requisitos });
    await gravar(n.id, { requisitos_id: requisitos, requisitos_em: new Date().toISOString() });
    return apagarDocumentos(n.id);
  }
  // Logo depois de um envio a operadora ainda pode mostrar a recusa anterior.
  const recente = n.requisitos_em && Date.now() - new Date(n.requisitos_em).getTime() < 10 * 60_000;
  if (tel["requirements_status"] === "requirement-info-exception" && !recente) {
    const { decryptApiKey } = await import("./whatsapp-ai.server");
    const { pessoa } = JSON.parse(await decryptApiKey(n.dados_cifrados)) as Titular;
    const recusadas = ((tel["regulatory_requirements"] ?? []) as Json[]).filter((r) => r["status"] === "declined").map((r) => String(r["requirement_id"]));
    const doCliente = recusadas.filter((r) => r in NOME_EXIGENCIA && !NAO_SE_APLICA[pessoa].includes(r));
    // Recusa só do que não vale para este titular: reenviar os mesmos documentos não resolve, é com a operadora.
    if (recusadas.length && !doCliente.length) throw new Error(`A operadora recusou só o que não se aplica a ${pessoa === "pf" ? "pessoa física" : "empresa"} (${recusadas.map((r) => NOME_EXIGENCIA[r] ?? r).join(", ")}). Fale com o suporte da Telnyx.`);
    const itens = doCliente.map((r) => `${NOME_EXIGENCIA[r]} (${COMO_CORRIGIR[r]})`);
    await gravar(n.id, { status: "correcao", motivo: `A operadora recusou: ${itens.join("; ") || "um dos documentos"}. Corrija e envie de novo, sem pagar outra vez.` });
  } else if (tel["requirements_status"] === "requirement-info-pending" && !recente) throw new Error("A operadora diz que falta informação no pedido. Confira no portal da Telnyx.");
}

/** Número cancelado: desliga o atendimento e devolve à operadora, para a mensalidade parar. */
async function devolver(n: Pedido) {
  const env = getLivekitEnv();
  const itens = async (metodo: string) => ((await chamarLivekitSip(env, metodo, {}))["items"] ?? []) as Json[];
  const doNumero = (t: Json) => ((t["numbers"] ?? []) as string[]).includes(n.numero ?? "");
  const entradas = (await itens("ListSIPInboundTrunk")).filter(doNumero).map((t) => String(t["sip_trunk_id"]));
  if (entradas.length) for (const r of await itens("ListSIPDispatchRule")) if (((r["trunk_ids"] ?? []) as string[]).some((t) => entradas.includes(t))) await chamarLivekitSip(env, "DeleteSIPDispatchRule", { sip_dispatch_rule_id: r["sip_dispatch_rule_id"] });
  const saidas = (await itens("ListSIPOutboundTrunk")).filter((t) => t["name"] === `omniasyn-saida-${n.id}`).map((t) => String(t["sip_trunk_id"]));
  for (const t of [...entradas, ...saidas]) await chamarLivekitSip(env, "DeleteSIPTrunk", { sip_trunk_id: t });
  await telnyx("DELETE", `/phone_numbers/${n.operadora_id}`).catch((e) => { if (!(e instanceof ErroTelnyx && e.status === 404)) throw e; });
  const { error } = await (await bancoVoz()).from("configuracoes_sip").delete().eq("user_id", n.user_id).eq("telefone_associado", n.numero).eq("sip_usuario", USUARIO_LINHA_PAINEL);
  if (error) throw new Error(`linha: ${error.message}`);
  await gravar(n.id, { liberado_em: new Date().toISOString() });
}

async function andar(n: Pedido) {
  try {
    if (n.status === "cancelado") await devolver(n);
    else if (n.pedido_id) await acompanharPedido(n);
    else await comprar(n);
    await gravar(n.id, { falha: null });
  } catch (e) {
    const falha = e instanceof Error ? e.message : "falha";
    console.error("voz número", n.id, falha);
    await gravar(n.id, { falha: falha.slice(0, 400) }).catch(() => undefined);
  }
}

/** Avança os pedidos em aberto. Com `id`, só aquele (logo depois do envio). */
export async function processarNumeros(id?: string): Promise<number> {
  if (!vendaDeNumerosAtiva()) return 0;
  const pedidos = await chamarBanco<Pedido[] | null>("voz_tomar_numeros", id ? { p_id: id } : {});
  for (const n of pedidos ?? []) await andar(n);
  return pedidos?.length ?? 0;
}

const maisVelhoQue = (quando: string | null, horas: number) => !quando || Date.now() - new Date(quando).getTime() > horas * 3_600_000;

/** Saldo da operadora a cada hora e DDDs em estoque uma vez por dia. */
export async function conferirOperadora() {
  if (!vendaDeNumerosAtiva()) return;
  const o = await lerOperadora();
  if (maisVelhoQue(o.saldo_em, 1)) {
    const saldo = Number(objeto(await telnyx("GET", "/balance"))["available_credit"]);
    if (Number.isFinite(saldo)) await gravarOperadora({ saldo, saldo_em: new Date().toISOString() });
  }
  if (!maisVelhoQue(o.ddds_em, 24)) return;
  // Marca antes: se a conferência falhar no meio, vale a lista anterior até amanhã.
  await gravarOperadora({ ddds_em: new Date().toISOString() });
  const fila = [...TODOS_DDDS], ddds: string[] = [];
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let d = fila.shift(); d; d = fila.shift()) if ((await numerosDisponiveis(d, 5)).length) ddds.push(d);
  }));
  if (ddds.length) await gravarOperadora({ ddds: ddds.sort() });
}

/** Para o dono do sistema: saldo na operadora e pedidos que pararam. */
export async function situacaoOperadora() {
  const { data, error } = await (await bancoVoz()).from("voz_numeros").select("id, ddd, falha, criado_em").in("status", ["em_analise", "correcao", "cancelado"]).not("falha", "is", null).order("criado_em").limit(20);
  if (error) throw new Error("Não foi possível ler os pedidos.");
  const o = await lerOperadora();
  return { saldo: o.saldo === null ? null : Number(o.saldo), parados: (data ?? []) as { id: string; ddd: string; falha: string; criado_em: string }[] };
}

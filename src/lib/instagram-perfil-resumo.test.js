import { afterEach, beforeEach, expect, mock, test } from "bun:test";

let cache = null;
let salvo;
let erroCache = false;
const filtros = [];
mock.module("@/integrations/supabase/chat-db.server", () => ({ chatDb: {
  from: (table) => {
    expect(table).toBe("instagram_contact_profiles");
    const query = {
      select: () => query,
      eq: (campo, valor) => { filtros.push([campo, valor]); return query; },
      maybeSingle: async () => ({ data: cache, error: erroCache ? { message: "cache indisponível" } : null }),
      upsert: async (row) => { salvo = row; return { error: erroCache ? { message: "cache indisponível" } : null }; },
    };
    return query;
  },
} }));
mock.module("@/lib/instagram-conexao.server", () => ({
  obterCredencialInstagram: async (owner, reference) => {
    expect(owner).toBe("owner-test");
    return { ...reference, token: "test-token" };
  },
}));
const { perfilContatoDirect } = await import("./instagram-direct.server");
const originalFetch = globalThis.fetch;
const referencia = { pageId: "page-test", igId: "account-test" };
beforeEach(() => { cache = null; salvo = undefined; erroCache = false; filtros.length = 0; });
afterEach(() => { globalThis.fetch = originalFetch; });
const consultar = () => perfilContatoDirect("owner-test", referencia, "contact-test", false);
const conversas = { data: [{ participants: { data: [{ id: "contact-test" }] } }] };

test("preserva seguidores e relacionamento de conta pessoal quando Business Discovery não está disponível", async () => {
  globalThis.fetch = mock(async (url) => {
    const fields = new URL(url).searchParams.get("fields");
    if (String(url).includes("/conversations?")) return Response.json(conversas);
    if (fields?.includes("business_discovery")) return Response.json({ error: { code: 100 } }, { status: 400 });
    return Response.json({ name: "Contato", username: "contato", follower_count: 124, is_user_follow_business: true, is_business_follow_user: false, is_verified_user: true });
  });
  const p = await consultar();
  expect(p.follower_count).toBe(124);
  expect(p.is_user_follow_business).toBe(true);
  expect(p.is_business_follow_user).toBe(false);
  expect(p.is_verified_user).toBe(true);
  expect(p.follows_count).toBeUndefined();
});

test("consulta apenas resumo profissional, sem posts ou métricas de engajamento", async () => {
  globalThis.fetch = mock(async (url) => {
    const fields = new URL(url).searchParams.get("fields");
    if (String(url).includes("/conversations?")) return Response.json(conversas);
    if (fields?.includes("business_discovery")) {
      expect(fields).toBe("business_discovery.username(contato){followers_count,follows_count,media_count,biography,website}");
      return Response.json({ business_discovery: { followers_count: 1400, follows_count: 200, media_count: 32, biography: "Bio real", website: "https://example.com" } });
    }
    return Response.json({ name: "Contato", username: "contato", follower_count: 1399 });
  });
  const p = await consultar();
  expect(p.follower_count).toBe(1400);
  expect(p.follows_count).toBe(200);
  expect(p.media_count).toBe(32);
  expect(p.biography).toBe("Bio real");
  expect(p.website).toBe("https://example.com");
  expect(p.posts).toBeUndefined();
  expect(p.metricas).toBeUndefined();
});

test("campo opcional recusado não bloqueia nome, usuário, seguidores zero e relacionamento", async () => {
  globalThis.fetch = mock(async (url) => {
    const fields = new URL(url).searchParams.get("fields");
    if (String(url).includes("/conversations?")) return Response.json(conversas);
    if (fields === "name,username,profile_pic") return Response.json({ name: "Contato", username: "contato" });
    if (fields === "follower_count") return Response.json({ follower_count: 0 });
    if (fields === "is_user_follow_business") return Response.json({ is_user_follow_business: false });
    return Response.json({ error: { code: 100 } }, { status: 400 });
  });
  const p = await consultar();
  expect(p.status).toBe("available");
  expect(p.name).toBe("Contato");
  expect(p.username).toBe("contato");
  expect(p.follower_count).toBe(0);
  expect(p.is_user_follow_business).toBe(false);
  expect(p.is_verified_user).toBeUndefined();
});

test("cache indisponível não impede exibir dados obtidos da Meta", async () => {
  erroCache = true;
  globalThis.fetch = mock(async (url) => Response.json(String(url).includes("/conversations?") ? conversas : { name: "Contato", follower_count: 15 }));
  expect((await consultar()).follower_count).toBe(15);
  expect(salvo.user_id).toBe("owner-test");
  expect(salvo.ig_id).toBe("account-test");
  expect(salvo.igsid).toBe("contact-test");
  expect(filtros).toEqual([["user_id", "owner-test"], ["ig_id", "account-test"], ["igsid", "contact-test"]]);
});

test("cache antigo com métricas é substituído pelo resumo", async () => {
  cache = { dados: { name: "Antigo", posts: [] }, updated_at: new Date().toISOString(), avatar_path: null };
  globalThis.fetch = mock(async (url) => Response.json(String(url).includes("/conversations?") ? conversas : { name: "Atual", follower_count: 22 }));
  expect((await consultar()).name).toBe("Atual");
  expect(salvo.dados.resumo_version).toBe(1);
});

test("não consulta perfil de um contato que não pertence à conta conectada", async () => {
  globalThis.fetch = mock(async () => Response.json({ data: [] }));
  await expect(consultar()).rejects.toThrow("Este contato não pertence ao Direct da conta conectada.");
  expect(globalThis.fetch).toHaveBeenCalledTimes(1);
});
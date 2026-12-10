import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useFacebook } from "./facebook-conexao";
import { listarDirectFacebook } from "./facebook.functions";
import { atualizarLeiturasDirect, chaveLeiturasDirect, EVENTO_LEITURA_DIRECT, lerLeiturasDirect, salvarLeiturasDirect, temNaoLidasDirect } from "./instagram-direct-leitura";

export function useNaoLidasFacebook(ativo: boolean) {
  const fb = useFacebook(ativo), listar = useServerFn(listarDirectFacebook);
  const chave = fb.usuarioId && fb.conexao ? chaveLeiturasDirect(fb.usuarioId, `facebook:${fb.conexao.fbId}`) : null;
  const consulta = useQuery({ queryKey: ["facebook-direct", fb.conexao?.fbId, "todos", ""], enabled: ativo && Boolean(fb.conexao), staleTime: 5000, refetchInterval: (q) => q.state.error ? 30000 : 5000,
    queryFn: () => { if (!fb.conexao) throw new Error("Facebook não conectado."); return listar({ data: { ...fb.conexao, filtro: "todos", busca: "" } }); } });
  const [naoLidas, setNaoLidas] = useState(false);
  useEffect(() => {
    if (!chave || !consulta.data) { setNaoLidas(false); return; }
    let atuais = {};
    try { atuais = lerLeiturasDirect(localStorage.getItem(chave)); } catch { /* Preferência local opcional. */ }
    const r = atualizarLeiturasDirect(consulta.data, atuais);
    if (r.alterado) salvarLeiturasDirect(chave, r.leituras);
    setNaoLidas(temNaoLidasDirect(r.leituras));
  }, [chave, consulta.data]);
  useEffect(() => {
    if (!chave) return;
    const atualizar = () => { try { setNaoLidas(temNaoLidasDirect(lerLeiturasDirect(localStorage.getItem(chave)))); } catch { setNaoLidas(false); } };
    const evento = (e: Event) => { if ((e as CustomEvent<string>).detail === chave) atualizar(); };
    const storage = (e: StorageEvent) => { if (e.key === chave) atualizar(); };
    window.addEventListener(EVENTO_LEITURA_DIRECT, evento); window.addEventListener("storage", storage);
    return () => { window.removeEventListener(EVENTO_LEITURA_DIRECT, evento); window.removeEventListener("storage", storage); };
  }, [chave]);
  return naoLidas;
}

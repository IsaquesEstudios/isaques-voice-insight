import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { registrarCliqueAfiliado, registrarIndicacao } from "@/lib/afiliados.functions";
import { REF_STORAGE_KEY } from "@/lib/planos";

const CODIGO = /^[a-z0-9]{6,12}$/;

/** Na página inicial: guarda o código ?ref= do convite e conta o clique. */
export function useCapturarRef() {
  const clique = useServerFn(registrarCliqueAfiliado);
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get("ref")?.toLowerCase();
    if (!ref || !CODIGO.test(ref)) return;
    if (localStorage.getItem(REF_STORAGE_KEY) !== ref) {
      localStorage.setItem(REF_STORAGE_KEY, ref);
      void clique({ data: { codigo: ref } });
    }
  }, [clique]);
}

/** Dentro do painel: vincula a conta ao afiliado guardado e limpa o código. */
export function ReferralClaim() {
  const registrar = useServerFn(registrarIndicacao);
  useEffect(() => {
    const ref = localStorage.getItem(REF_STORAGE_KEY);
    if (!ref || !CODIGO.test(ref)) return;
    registrar({ data: { codigo: ref } })
      .then(() => localStorage.removeItem(REF_STORAGE_KEY))
      .catch(() => {});
  }, [registrar]);
  return null;
}

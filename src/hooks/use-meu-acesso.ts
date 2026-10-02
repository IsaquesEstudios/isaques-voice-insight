import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { getMeuAcesso } from "@/lib/equipe.functions";

export function useMeuAcesso() {
  const fn = useServerFn(getMeuAcesso);
  return useQuery({ queryKey: ["meu-acesso"], queryFn: () => fn(), staleTime: 60_000 });
}

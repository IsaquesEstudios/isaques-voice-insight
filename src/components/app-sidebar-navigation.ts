export type ItemRota = {
  url: string;
  activePaths?: string[];
};

export function itemEstaAtivo(item: ItemRota, pathname: string) {
  return (item.activePaths ?? [item.url]).some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}

export function grupoDaRota<T extends { label: string; items: ItemRota[] }>(
  grupos: T[],
  pathname: string,
) {
  return (
    grupos.find((grupo) => grupo.items.some((item) => itemEstaAtivo(item, pathname)))?.label ?? null
  );
}

export function alternarGrupo(atual: string | null, label: string) {
  return atual === label ? null : label;
}

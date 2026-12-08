// Disabled capture uses the existing empty-field contract, without a schema change.
export function camposCapturaParaSalvar(ativo: boolean, campos: string[]): string[] {
  return ativo ? campos.map((campo) => campo.trim()).filter(Boolean) : [];
}
import type { ComponentType } from 'react'
import { template as avisoAtendimento } from './aviso-atendimento'
import { template as conviteEquipe } from './convite-equipe'
import { template as lembreteReuniao } from './lembrete-reuniao'
import { template as publicacaoFalhou } from './publicacao-falhou'
import { template as resumoSemanal } from './resumo-semanal'
import { template as reuniaoMarcada } from './reuniao-marcada'

export interface TemplateEntry {
  component: ComponentType<any>
  subject: string | ((data: Record<string, any>) => string)
  displayName?: string
  previewData?: Record<string, any>
  /** Fixed recipient — overrides caller-provided recipientEmail when set. */
  to?: string
}

/**
 * Template registry — maps template names to their React Email components.
 * Import and register new templates here after creating them in this directory.
 *
 * Example:
 *   import { template as welcomeTemplate } from './welcome'
 *   // then add to TEMPLATES: 'welcome': welcomeTemplate
 */
export const TEMPLATES: Record<string, TemplateEntry> = {
  'aviso-atendimento': avisoAtendimento,
  'convite-equipe': conviteEquipe,
  'lembrete-reuniao': lembreteReuniao,
  'publicacao-falhou': publicacaoFalhou,
  'resumo-semanal': resumoSemanal,
  'reuniao-marcada': reuniaoMarcada,
}

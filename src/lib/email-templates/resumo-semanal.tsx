import React from 'react'
import { Body, Container, Head, Heading, Html, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'
import { container, destaque, discreto, main, marca, texto, titulo } from './estilos'

interface Props {
  periodo?: string
  recebidas?: number
  enviadas?: number
  respostasIa?: number
  leads?: number
  reunioes?: number
}

const n = (v = 0) => v.toLocaleString('pt-BR')

const Email = ({ periodo, recebidas, enviadas, respostasIa, leads, reunioes }: Props) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>{`Resumo da semana de ${periodo}`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={marca}>OMNIASYN</Text>
        <Heading style={titulo}>Resumo da semana</Heading>
        <Text style={texto}>Período: {periodo}</Text>
        <Section style={destaque}>
          <Text style={texto}>Mensagens recebidas no WhatsApp: <strong>{n(recebidas)}</strong></Text>
          <Text style={texto}>Mensagens enviadas no WhatsApp: <strong>{n(enviadas)}</strong></Text>
          <Text style={texto}>Atendimentos respondidos pela IA: <strong>{n(respostasIa)}</strong></Text>
          <Text style={texto}>Novos leads: <strong>{n(leads)}</strong></Text>
          <Text style={{ ...texto, margin: '0' }}>Reuniões marcadas pela IA: <strong>{n(reunioes)}</strong></Text>
        </Section>
        <Text style={discreto}>Enviado toda segunda-feira. Para parar de receber, desligue em E-mails no painel.</Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: Email,
  subject: (d: Record<string, any>) => `Resumo da semana: ${d['periodo'] ?? ''}`,
  displayName: 'Resumo semanal',
  previewData: { periodo: '14/12 a 20/12', recebidas: 1200, enviadas: 980, respostasIa: 560, leads: 12, reunioes: 4 },
} satisfies TemplateEntry

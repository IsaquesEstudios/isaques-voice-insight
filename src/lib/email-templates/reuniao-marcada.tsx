import React from 'react'
import { Body, Container, Head, Heading, Html, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'
import { container, destaque, destaqueTexto, discreto, main, marca, texto, titulo } from './estilos'

interface Props {
  nome?: string
  dia?: string
  hora?: string
  canal?: string
  contato?: string
  telefone?: string
  email?: string
  agente?: string
  confirmar?: boolean
}

const Email = ({ nome = 'Cliente', dia, hora, canal, contato, telefone, email, agente, confirmar }: Props) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>{`Reunião com ${nome} em ${dia}, ${hora}`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={marca}>OMNIASYN</Text>
        <Heading style={titulo}>Nova reunião marcada</Heading>
        <Section style={destaque}>
          <Text style={destaqueTexto}>{dia}, {hora}</Text>
        </Section>
        <Text style={texto}>
          Cliente: {nome}<br />Telefone: {telefone || 'Não informado'}<br />E-mail: {email || 'Não informado'}<br />
          Contato no {canal}: {contato}{agente ? <><br />Marcada por: {agente} (IA)</> : null}
        </Text>
        {confirmar ? <Text style={texto}>Atenção: o Google Agenda recusou este evento. Confirme o horário com o cliente.</Text> : null}
        <Text style={discreto}>Para parar de receber este aviso, desligue em E-mails no painel.</Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: Email,
  subject: (d: Record<string, any>) => `Reunião marcada: ${d['nome'] ?? 'Cliente'}, ${d['dia'] ?? ''} ${d['hora'] ?? ''}`.trim(),
  displayName: 'Reunião marcada',
  previewData: { nome: 'Maria', dia: '15/01', hora: '14:00', canal: 'WhatsApp', contato: '+5511999999999', telefone: '11999999999', email: 'maria@exemplo.com', agente: 'Ana' },
} satisfies TemplateEntry

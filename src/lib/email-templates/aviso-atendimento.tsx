import React from 'react'
import { Body, Container, Head, Heading, Html, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'
import { container, destaque, destaqueTexto, main, marca, texto, titulo } from './estilos'

interface Props {
  assunto?: string
  cliente?: string
  contato?: string
  detalhes?: string[]
}

const Email = ({ assunto = 'Aviso de atendimento', cliente, contato, detalhes = [] }: Props) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>{assunto}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={marca}>OMNIASYN</Text>
        <Heading style={titulo}>{assunto}</Heading>
        <Text style={texto}>Cliente: {cliente || 'Não informado'}<br />Contato: {contato}</Text>
        <Section style={destaque}>
          {detalhes.map((linha, i) => <Text key={i} style={destaqueTexto}>{linha}</Text>)}
        </Section>
        <Text style={texto}>Abra a conversa no painel para continuar o atendimento.</Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: Email,
  subject: (d: Record<string, any>) => String(d['assunto'] ?? 'Aviso de atendimento'),
  displayName: 'Aviso de atendimento',
  previewData: { assunto: 'Cliente precisa de atendimento humano: Maria', cliente: 'Maria', contato: '+5511999999999', detalhes: ['Pediu para falar com uma pessoa sobre o plano mensal.'] },
} satisfies TemplateEntry

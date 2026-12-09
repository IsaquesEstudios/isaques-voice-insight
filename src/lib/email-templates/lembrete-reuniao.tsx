import React from 'react'
import { Body, Container, Head, Heading, Html, Link, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'
import { container, destaque, destaqueTexto, main, marca, texto, titulo } from './estilos'

interface Props {
  nome?: string
  dia?: string
  hora?: string
  agente?: string
  link?: string
}

const quando = (dia?: string, hora?: string) => (dia && hora ? `${dia} às ${hora}` : dia || hora || '')

const Email = ({ nome, dia, hora, agente, link }: Props) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>Lembrete do seu horário marcado{quando(dia, hora) ? ` para ${quando(dia, hora)}` : ''}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={marca}>OMNIASYN</Text>
        <Heading style={titulo}>{nome ? `Olá, ${nome}!` : 'Olá!'}</Heading>
        <Text style={texto}>Este é um lembrete do seu horário marcado{agente ? ` no atendimento com ${agente}` : ''}.</Text>
        {quando(dia, hora) ? (
          <Section style={destaque}>
            <Text style={destaqueTexto}>{quando(dia, hora)}</Text>
          </Section>
        ) : null}
        {link ? <Text style={texto}>Link da reunião: <Link href={link}>{link}</Link></Text> : null}
        <Text style={texto}>Se precisar remarcar, fale com a gente pelo mesmo canal em que o horário foi marcado.</Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: Email,
  subject: (d: Record<string, any>) => (quando(d['dia'], d['hora']) ? `Lembrete: seu horário em ${quando(d['dia'], d['hora'])}` : 'Lembrete do seu horário marcado'),
  displayName: 'Lembrete de reunião',
  previewData: { nome: 'Maria Souza', dia: '14/12', hora: '15:00', agente: 'Clara' },
} satisfies TemplateEntry

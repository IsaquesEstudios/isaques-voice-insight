import React from 'react'
import { Body, Container, Head, Heading, Html, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'
import { container, destaque, destaqueTexto, main, marca, texto, titulo } from './estilos'

interface Props {
  rede?: string
  conta?: string
  quando?: string
  motivo?: string
}

const Email = ({ rede = 'rede social', conta, quando, motivo }: Props) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>Uma publicação do {rede} não saiu</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={marca}>OMNIASYN</Text>
        <Heading style={titulo}>Uma publicação não saiu</Heading>
        <Text style={texto}>A publicação do {rede}{conta ? ` na conta @${conta}` : ''}{quando ? `, marcada para ${quando},` : ''} não foi publicada.</Text>
        {motivo ? (
          <Section style={destaque}>
            <Text style={destaqueTexto}>{motivo}</Text>
          </Section>
        ) : null}
        <Text style={texto}>Abra Publicações no painel para tentar de novo ou cancelar. Os arquivos ainda não recebidos pela rede ficam guardados por 7 dias.</Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: Email,
  subject: (d: Record<string, any>) => `Sua publicação do ${d['rede'] ?? 'Instagram'} não saiu`,
  displayName: 'Publicação não saiu',
  previewData: { rede: 'Instagram', conta: 'minhaloja', quando: '23/12/2026, 10:00', motivo: 'A autorização da conta expirou. Conecte a conta novamente e tente de novo.' },
} satisfies TemplateEntry

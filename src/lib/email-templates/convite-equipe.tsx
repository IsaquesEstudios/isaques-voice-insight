import React from 'react'
import { Body, Button, Container, Head, Heading, Html, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'
import { botao, container, discreto, main, marca, texto, titulo } from './estilos'

interface Props {
  nome?: string
  link?: string
}

const Email = ({ nome, link }: Props) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>Seu acesso à equipe no painel Omniasyn foi liberado</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={marca}>OMNIASYN</Text>
        <Heading style={titulo}>{nome ? `Olá, ${nome}!` : 'Olá!'}</Heading>
        <Text style={texto}>Seu acesso à equipe no painel Omniasyn foi liberado. Para entrar, defina sua senha pelo botão abaixo.</Text>
        {link ? <Section style={{ margin: '8px 0 24px' }}><Button href={link} style={botao}>Finalizar meu acesso</Button></Section> : null}
        <Text style={texto}>O link é pessoal e vale para um único uso. Se ele expirar, peça um novo ao administrador da sua equipe.</Text>
        {link ? <Text style={discreto}>Se o botão não abrir, copie este endereço no navegador: {link}</Text> : null}
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: Email,
  subject: 'Seu acesso à equipe no painel Omniasyn',
  displayName: 'Convite de equipe',
  previewData: { nome: 'Maria Souza', link: 'https://app.omniasyn.com/reset-password' },
} satisfies TemplateEntry

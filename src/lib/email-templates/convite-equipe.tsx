import React from 'react'
import { Body, Button, Container, Head, Heading, Html, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'
import { botao, container, destaque, destaqueTexto, discreto, main, marca, texto, titulo } from './estilos'

interface Props {
  nome?: string
  email?: string
  link?: string
}

const Email = ({ nome, email, link }: Props) => (
  <Html lang="pt-BR" dir="ltr">
    <Head />
    <Preview>Seu acesso à equipe no painel Omniasyn foi liberado</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={marca}>OMNIASYN</Text>
        <Heading style={titulo}>{nome ? `Olá, ${nome}!` : 'Olá!'}</Heading>
        <Text style={texto}>Seu acesso à equipe no painel Omniasyn foi liberado. Para entrar, salve sua senha pelo botão abaixo.</Text>
        {email ? <Section style={destaque}><Text style={{ ...discreto, margin: '0 0 4px' }}>E-mail cadastrado para o seu acesso</Text><Text style={destaqueTexto}>{email}</Text></Section> : null}
        {link ? <Section style={{ margin: '8px 0 24px' }}><Button href={link} style={botao}>Salvar minha senha</Button></Section> : null}
        <Text style={texto}>O link é pessoal e vale para um único uso. Se ele expirar, peça um novo ao administrador da sua equipe.</Text>
        {link ? <Text style={discreto}>Link para salvar a senha (se o botão não abrir, copie este endereço no navegador): {link}</Text> : null}
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: Email,
  subject: 'Seu acesso à equipe no painel Omniasyn',
  displayName: 'Convite de equipe',
  previewData: { nome: 'Maria Souza', email: 'maria@empresa.com', link: 'https://app.omniasyn.com/reset-password' },
} satisfies TemplateEntry

# Pré-sala antes de entrar na reunião

## Problema
Hoje o microfone liga primeiro e a câmera liga uns 2 a 3 segundos depois. Quando a câmera liga, o navegador reinicia o áudio e a fala desse momento se perde.

## O que muda para o usuário
Antes de entrar na reunião aparece uma tela de **pré-sala** com:
- A imagem da própria câmera ao vivo.
- Uma barrinha que se mexe quando você fala, para confirmar o microfone.
- Botões para ligar/desligar câmera e microfone.
- Listas para escolher microfone, câmera e alto-falante.
- O nome da reunião e o botão **Entrar na reunião**.

Ao clicar em Entrar, você entra com câmera e microfone já funcionando, sem o corte de áudio. Vale para organizador e convidados.

Se o navegador não liberar a câmera ou o microfone, a pré-sala mostra o aviso e permite entrar só com o que estiver disponível.

## Detalhes técnicos
- Novo componente `MeetingPreJoin` em `src/components/reunioes/` usando `createLocalTracks({ audio: MEETING_AUDIO_CAPTURE, video: true })` — câmera e microfone abertos juntos, uma só vez. Medidor de nível via `AudioContext` + `AnalyserNode` com `Progress` do design system; controles com `Button`, `Select`, `Switch`, `Card`.
- `LivekitMeetingRoom` ganha estado `preJoin`; enquanto ativo, renderiza a pré-sala em vez do `LiveKitRoom`.
- Ao entrar: `LiveKitRoom` com `audio={false}` e `video={false}`; dentro da sala, ao conectar (`RoomEvent.Connected`), publica as faixas já criadas com `room.localParticipant.publishTrack(t)` — sem reabrir dispositivos. Se câmera/microfone estavam desligados na pré-sala, publica a faixa mutada ou não publica.
- Dispositivos escolhidos passam como `deviceId` nas faixas; faixas são paradas se o usuário sair da pré-sala sem entrar.
- Arquivo alterado: `src/components/reunioes/livekit-meeting-room.tsx` (só o trecho de entrada) e o novo componente.
- Verificação: compilação e teste no navegador da pré-sala (câmera falsa do Chromium).

import { useEffect, useRef, useState } from "react";
import {
  createLocalTracks,
  Room,
  type AudioCaptureOptions,
  type LocalAudioTrack,
  type LocalTrack,
  type LocalVideoTrack,
  Track,
} from "livekit-client";
import { Loader2, Mic, MicOff, Video, VideoOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Progress } from "@/design-system/the-cozy-codex-533835";

export interface PreJoinResult {
  tracks: LocalTrack[];
  micOn: boolean;
  camOn: boolean;
  speakerId?: string;
}

interface Props {
  roomName: string;
  audioCapture: AudioCaptureOptions;
  onJoin: (r: PreJoinResult) => void;
}

/** Abre câmera e microfone juntos, uma única vez, antes de entrar na sala. */
export function MeetingPreJoin({ roomName, audioCapture, onJoin }: Props) {
  const [tracks, setTracks] = useState<LocalTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [aviso, setAviso] = useState<string | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [level, setLevel] = useState(0);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [micId, setMicId] = useState<string>();
  const [camId, setCamId] = useState<string>();
  const [speakerId, setSpeakerId] = useState<string>();
  const videoRef = useRef<HTMLVideoElement>(null);
  const joinedRef = useRef(false);
  const tracksRef = useRef<LocalTrack[]>([]);

  // (Re)cria as faixas juntas quando o aparelho escolhido muda.
  useEffect(() => {
    let cancel = false;
    setLoading(true);
    (async () => {
      tracksRef.current.forEach((t) => t.stop());
      let novas: LocalTrack[] = [];
      try {
        novas = await createLocalTracks({
          audio: { ...audioCapture, deviceId: micId },
          video: { deviceId: camId },
        });
        setAviso(null);
      } catch {
        // Tenta separadamente para entrar com o que estiver disponível.
        const parciais = await Promise.allSettled([
          createLocalTracks({ audio: { ...audioCapture, deviceId: micId } }),
          createLocalTracks({ video: { deviceId: camId } }),
        ]);
        novas = parciais.flatMap((p) => (p.status === "fulfilled" ? p.value : []));
        const semMic = !novas.some((t) => t.kind === Track.Kind.Audio);
        const semCam = !novas.some((t) => t.kind === Track.Kind.Video);
        setAviso(
          semMic && semCam
            ? "O navegador não liberou a câmera nem o microfone. Você pode entrar sem eles."
            : semMic
              ? "O navegador não liberou o microfone."
              : semCam
                ? "O navegador não liberou a câmera."
                : null,
        );
      }
      if (cancel) {
        novas.forEach((t) => t.stop());
        return;
      }
      tracksRef.current = novas;
      setTracks(novas);
      setLoading(false);
      try {
        setDevices(await Room.getLocalDevices(undefined, false));
      } catch {
        /* sem lista */
      }
    })();
    return () => {
      cancel = true;
    };
  }, [micId, camId, audioCapture]);

  // Para as faixas se a pessoa sair sem entrar.
  useEffect(
    () => () => {
      if (!joinedRef.current) tracksRef.current.forEach((t) => t.stop());
    },
    [],
  );

  const video = tracks.find((t) => t.kind === Track.Kind.Video) as LocalVideoTrack | undefined;
  const audio = tracks.find((t) => t.kind === Track.Kind.Audio) as LocalAudioTrack | undefined;

  useEffect(() => {
    const el = videoRef.current;
    if (!video || !el) return;
    video.attach(el);
    return () => {
      video.detach(el);
    };
  }, [video]);

  // Medidor de nível do microfone.
  useEffect(() => {
    if (!audio) return;
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(new MediaStream([audio.mediaStreamTrack]));
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    let raf = 0;
    const tick = () => {
      an.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += ((v - 128) / 128) ** 2;
      setLevel(Math.min(100, Math.sqrt(sum / buf.length) * 300));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      void ctx.close();
    };
  }, [audio]);

  useEffect(() => {
    if (!audio) return;
    if (micOn) void audio.unmute();
    else void audio.mute();
  }, [micOn, audio]);

  useEffect(() => {
    if (!video) return;
    if (camOn) void video.unmute();
    else void video.mute();
  }, [camOn, video]);

  const mics = devices.filter((d) => d.kind === "audioinput");
  const cams = devices.filter((d) => d.kind === "videoinput");
  const speakers = devices.filter((d) => d.kind === "audiooutput");

  const join = () => {
    joinedRef.current = true;
    onJoin({ tracks, micOn: micOn && !!audio, camOn: camOn && !!video, speakerId });
  };

  const field = (
    id: string,
    label: string,
    list: MediaDeviceInfo[],
    value: string | undefined,
    set: (v: string) => void,
  ) =>
    list.length > 0 && (
      <div className="min-w-0 space-y-2">
        <Label htmlFor={id}>{label}</Label>
        <Select value={value ?? list[0]?.deviceId} onValueChange={set}>
          <SelectTrigger id={id} className="w-full min-w-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {list.map((d) => (
              <SelectItem key={d.deviceId} value={d.deviceId || "default"}>
                <span className="truncate">{d.label || label}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );

  return (
    <div className="mx-auto w-full max-w-3xl py-8">
      <Card>
        <CardHeader>
          <CardTitle>Pronto para entrar?</CardTitle>
          <p className="text-sm text-muted-foreground">
            Reunião <span className="font-mono">{roomName}</span>. Confira sua câmera e seu
            microfone antes de entrar.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative aspect-video w-full overflow-hidden rounded-md bg-muted">
            <video
              ref={videoRef}
              muted
              playsInline
              className={`h-full w-full object-cover ${camOn && video ? "" : "invisible"}`}
            />
            {(loading || !camOn || !video) && (
              <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
                {loading ? <Loader2 className="h-6 w-6 animate-spin" /> : "Câmera desligada"}
              </div>
            )}
          </div>

          {aviso && (
            <p role="status" className="text-sm text-destructive">
              {aviso}
            </p>
          )}

          <div className="space-y-2">
            <Label>Nível do microfone</Label>
            <Progress value={micOn && audio ? level : 0} aria-label="Nível do microfone" />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={micOn ? "outline" : "destructive"}
              disabled={!audio}
              onClick={() => setMicOn((v) => !v)}
            >
              {micOn ? <Mic className="mr-2 h-4 w-4" /> : <MicOff className="mr-2 h-4 w-4" />}
              {micOn ? "Microfone ligado" : "Microfone desligado"}
            </Button>
            <Button
              type="button"
              variant={camOn ? "outline" : "destructive"}
              disabled={!video}
              onClick={() => setCamOn((v) => !v)}
            >
              {camOn ? <Video className="mr-2 h-4 w-4" /> : <VideoOff className="mr-2 h-4 w-4" />}
              {camOn ? "Câmera ligada" : "Câmera desligada"}
            </Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {field("pre-mic", "Microfone", mics, micId, setMicId)}
            {field("pre-cam", "Câmera", cams, camId, setCamId)}
            {field("pre-spk", "Alto-falante", speakers, speakerId, setSpeakerId)}
          </div>

          <Button type="button" className="w-full" disabled={loading} onClick={join}>
            Entrar na reunião
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

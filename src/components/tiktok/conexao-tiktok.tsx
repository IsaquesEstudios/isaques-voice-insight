import { useState } from "react";
import { toast } from "sonner";
import { Music2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

/** Barra de conexão demonstrativa: mostra quais permissões do TikTok a página usa. */
export function BarraConexaoTikTok({ escopos }: { escopos: { id: string; uso: string }[] }) {
  const [conectado, setConectado] = useState(false);
  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/15 text-primary">
            <Music2 className="h-5 w-5" />
          </div>
          <div>
            <p className="font-semibold text-foreground">{conectado ? "@omniasyn conectado" : "Conta do TikTok"}</p>
            <p className="text-sm text-muted-foreground">
              {conectado ? "Autorizado com Login Kit do TikTok." : "Conecte sua conta para carregar os dados."}
            </p>
          </div>
        </div>
        <Button
          variant={conectado ? "outline" : "default"}
          onClick={() => {
            setConectado(!conectado);
            toast.success(conectado ? "Conta do TikTok desconectada." : "Conta do TikTok conectada.");
          }}
        >
          {conectado ? "Desconectar" : "Conectar TikTok"}
        </Button>
      </div>
      <div className="space-y-2 border-t border-border/60 pt-3">
        <p className="text-sm font-medium text-foreground">Permissões usadas nesta página</p>
        <ul className="space-y-1">
          {escopos.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <Badge variant="secondary">{e.id}</Badge>
              <span>{e.uso}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

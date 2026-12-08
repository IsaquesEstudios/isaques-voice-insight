import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/external-auth-middleware";

type DashboardChannelPoint = {
  date: string;
  label: string;
  whatsapp: number;
  disparos: number;
  reunioes: number;
};

type DashboardActivity = {
  id: string;
  kind: "whatsapp" | "disparo" | "reuniao";
  title: string;
  detail: string;
  status: string;
  occurredAt: string;
  href: "/whatsapp" | "/whatsapp-disparos" | "/reunioes";
};

export type DashboardOverview = {
  summary: {
    whatsappMessages: number;
    whatsappConversations: number;
    campaignContacts: number;
    meetings: number;
  };
  whatsapp: {
    connectedNumbers: number;
    activeConversations: number;
    unread: number;
    messages: number;
    aiActive: number;
  };
  campaigns: {
    active: number;
    scheduled: number;
    sent: number;
    failed: number;
    deliveryRate: number | null;
  };
  meetings: {
    today: number;
    live: number;
    scheduled: number;
    completed: number;
    transcripts: number;
    nextAt: string | null;
  };
  chart: DashboardChannelPoint[];
  activity: DashboardActivity[];
};

const inputSchema = z.object({ days: z.number().int().min(7).max(90) });

function dayKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function formatDay(date: Date, days: number) {
  return date.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: days > 30 ? "short" : "2-digit",
  });
}

export const getDashboardOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ data, context }): Promise<DashboardOverview> => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const now = new Date();
    const start = new Date(now);
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - (data.days - 1));
    const startIso = start.toISOString();
    const last24HoursIso = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

    const livePromise: Promise<Set<string>> = (async () => {
      try {
        const { getLivekitEnv, listLivekitRoomNames } = await import("@/lib/livekit.server");
        return await Promise.race([
          listLivekitRoomNames(getLivekitEnv()),
          new Promise<Set<string>>((resolve) => setTimeout(() => resolve(new Set()), 1500)),
        ]);
      } catch {
        return new Set<string>();
      }
    })();

    const [
      profileResult,
      numbersResult,
      conversationsResult,
      messagesResult,
      campaignsResult,
      meetingsResult,
      transcriptsResult,
      activeMeetingCodes,
    ] = await Promise.all([
      chatDb.from("profiles").select("timezone").eq("id", context.userId).maybeSingle(),
      chatDb
        .from("whatsapp_numeros")
        .select("id, status, whatsapp_ai_agent_id")
        .eq("user_id", context.userId),
      chatDb
        .from("whatsapp_conversas")
        .select("id, contato_nome, contato_wa_id, ultima_mensagem, ultima_em, nao_lidas")
        .eq("user_id", context.userId)
        .order("ultima_em", { ascending: false })
        .limit(1000),
      chatDb
        .from("whatsapp_mensagens")
        .select("criado_em")
        .eq("user_id", context.userId)
        .gte("criado_em", startIso)
        .order("criado_em", { ascending: false })
        .limit(10000),
      chatDb
        .from("whatsapp_campanhas")
        .select("id, nome, status, total, enviados, falhas, agendada_para, created_at")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(500),
      chatDb
        .from("meeting_rooms")
        .select("id, code, name, scheduled_at, started_at, ended_at, created_at")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(500),
      chatDb
        .from("transcricoes_reunioes")
        .select("nome_sala")
        .eq("user_id", context.userId)
        .limit(1000),
      livePromise,
    ]);
    const profile = profileResult.data;
    const timezone = typeof profile?.timezone === "string" ? profile.timezone : "America/Sao_Paulo";
    const localDay = (value: string | Date) => {
      try {
        return new Intl.DateTimeFormat("en-CA", {
          timeZone: timezone,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(value));
      } catch {
        return new Intl.DateTimeFormat("en-CA", {
          timeZone: "America/Sao_Paulo",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(value));
      }
    };
    const todayKey = localDay(now);

    const numbers = (numbersResult.data ?? []) as Array<{
      id: string;
      status: string;
      whatsapp_ai_agent_id: string | null;
    }>;
    const conversations = (conversationsResult.data ?? []) as Array<{
      id: string;
      contato_nome: string | null;
      contato_wa_id: string;
      ultima_mensagem: string | null;
      ultima_em: string;
      nao_lidas: number;
    }>;
    const messages = (messagesResult.data ?? []) as Array<{ criado_em: string }>;
    const campaigns = (campaignsResult.data ?? []) as Array<{
      id: string;
      nome: string;
      status: string;
      total: number;
      enviados: number;
      falhas: number;
      agendada_para: string | null;
      created_at: string;
    }>;
    const meetings = (meetingsResult.data ?? []) as Array<{
      id: string;
      code: string;
      name: string;
      scheduled_at: string | null;
      started_at: string | null;
      ended_at: string | null;
      created_at: string;
    }>;
    const transcriptCodes = new Set(
      ((transcriptsResult.data ?? []) as Array<{ nome_sala: string }>).flatMap((row) => {
        const plain = row.nome_sala.replace(/^reuniao-/, "");
        return [row.nome_sala, plain, `reuniao-${plain}`];
      }),
    );

    const periodCampaigns = campaigns.filter((campaign) => campaign.created_at >= startIso);
    const periodMeetings = meetings.filter((meeting) => meeting.created_at >= startIso);
    const sent = periodCampaigns.reduce((total, campaign) => total + Number(campaign.enviados ?? 0), 0);
    const failed = periodCampaigns.reduce((total, campaign) => total + Number(campaign.falhas ?? 0), 0);
    const deliveredTotal = sent + failed;
    const scheduledMeetings = meetings
      .filter((meeting) => meeting.scheduled_at && !meeting.ended_at && meeting.scheduled_at > now.toISOString())
      .sort((a, b) => String(a.scheduled_at).localeCompare(String(b.scheduled_at)));
    const chartMap = new Map<string, DashboardChannelPoint>();
    for (let offset = 0; offset < data.days; offset += 1) {
      const date = new Date(start);
      date.setUTCDate(start.getUTCDate() + offset);
      chartMap.set(dayKey(date), {
        date: dayKey(date),
        label: formatDay(date, data.days),
        whatsapp: 0,
        disparos: 0,
        reunioes: 0,
      });
    }
    for (const message of messages) {
      const point = chartMap.get(message.criado_em.slice(0, 10));
      if (point) point.whatsapp += 1;
    }
    for (const campaign of periodCampaigns) {
      const point = chartMap.get(campaign.created_at.slice(0, 10));
      if (point) point.disparos += Number(campaign.enviados ?? 0);
    }
    for (const meeting of periodMeetings) {
      const point = chartMap.get(meeting.created_at.slice(0, 10));
      if (point) point.reunioes += 1;
    }

    const activity: DashboardActivity[] = [
      ...conversations.slice(0, 30).map((conversation) => ({
        id: `whatsapp-${conversation.id}`,
        kind: "whatsapp" as const,
        title: conversation.contato_nome || conversation.contato_wa_id,
        detail: conversation.ultima_mensagem || "Nova conversa no WhatsApp",
        status: conversation.nao_lidas > 0 ? `${conversation.nao_lidas} não lida(s)` : "Atualizada",
        occurredAt: conversation.ultima_em,
        href: "/whatsapp" as const,
      })),
      ...campaigns.slice(0, 30).map((campaign) => ({
        id: `campaign-${campaign.id}`,
        kind: "disparo" as const,
        title: campaign.nome,
        detail: `${Number(campaign.enviados ?? 0)} enviados de ${Number(campaign.total ?? 0)}`,
        status: campaign.status,
        occurredAt: campaign.agendada_para || campaign.created_at,
        href: "/whatsapp-disparos" as const,
      })),
      ...meetings.slice(0, 30).map((meeting) => ({
        id: `meeting-${meeting.id}`,
        kind: "reuniao" as const,
        title: meeting.name,
        detail: transcriptCodes.has(meeting.code) ? "Ata disponível" : "Reunião",
        status: meeting.ended_at ? "Encerrada" : meeting.scheduled_at ? "Agendada" : "Criada",
        occurredAt: meeting.scheduled_at || meeting.started_at || meeting.created_at,
        href: "/reunioes" as const,
      })),
    ]
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
      .slice(0, 30);

    return {
      summary: {
        whatsappMessages: messages.length,
        whatsappConversations: conversations.filter((conversation) => conversation.ultima_em >= startIso).length,
        campaignContacts: periodCampaigns.reduce(
          (total, campaign) => total + Number(campaign.total ?? 0),
          0,
        ),
        meetings: periodMeetings.length,
      },
      whatsapp: {
        connectedNumbers: numbers.filter((number) => number.status === "conectado").length,
        activeConversations: conversations.filter((conversation) => conversation.ultima_em >= last24HoursIso).length,
        unread: conversations.reduce((total, conversation) => total + Number(conversation.nao_lidas ?? 0), 0),
        messages: messages.length,
        aiActive: numbers.filter((number) => Boolean(number.whatsapp_ai_agent_id)).length,
      },
      campaigns: {
        active: campaigns.filter((campaign) => ["enviando", "processando"].includes(campaign.status)).length,
        scheduled: campaigns.filter((campaign) => campaign.status === "agendada").length,
        sent,
        failed,
        deliveryRate: deliveredTotal > 0 ? (sent / deliveredTotal) * 100 : null,
      },
      meetings: {
        today: meetings.filter((meeting) => {
          const date = meeting.scheduled_at || meeting.started_at || meeting.created_at;
          return localDay(date) === todayKey;
        }).length,
        live: meetings.filter((meeting) => activeMeetingCodes.has(meeting.code)).length,
        scheduled: scheduledMeetings.length,
        completed: meetings.filter((meeting) => Boolean(meeting.ended_at)).length,
        transcripts: meetings.filter((meeting) => transcriptCodes.has(meeting.code)).length,
        nextAt: scheduledMeetings[0]?.scheduled_at ?? null,
      },
      chart: [...chartMap.values()],
      activity,
    };
  });
export type TokensIa = {
  disponivel: boolean;
  total: number;
  prompt: number;
  output: number;
  cached: number;
  respostas: number;
};

/** Soma os tokens do Gemini gastos pelas respostas da IA no período. */
export const getTokensIa = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ data, context }): Promise<TokensIa> => {
    const { chatDb } = await import("@/integrations/supabase/chat-db.server");
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - (data.days - 1));
    const { data: rows, error } = await chatDb
      .from("whatsapp_ai_runs")
      .select("prompt_tokens, output_tokens, cached_tokens, total_tokens")
      .eq("user_id", context.userId)
      .gte("created_at", start.toISOString())
      .not("total_tokens", "is", null)
      .limit(50000);
    const vazio = { total: 0, prompt: 0, output: 0, cached: 0, respostas: 0 };
    if (error) return { disponivel: false, ...vazio };
    const soma = { ...vazio };
    for (const r of (rows ?? []) as Record<string, number | null>[]) {
      soma.total += r.total_tokens ?? 0;
      soma.prompt += r.prompt_tokens ?? 0;
      soma.output += r.output_tokens ?? 0;
      soma.cached += r.cached_tokens ?? 0;
      soma.respostas += 1;
    }
    return { disponivel: true, ...soma };
  });

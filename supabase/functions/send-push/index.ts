// deno-lint-ignore-file
// send-push — отправка Web Push участникам пары (M4).
//
// Вызывается клиентом после действий (новое дело, статус, сообщение).
// Безопасность: в заголовке идёт JWT пользователя, подписки читаются
// под его RLS (только своя пара), свои устройства отправителю не пушатся.
// Приватный VAPID-ключ живёт в секретах Edge Functions, в клиент не попадает.

import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const publicVapidKey = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const privateVapidKey = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
const subject = Deno.env.get("VAPID_SUBJECT") ?? "mailto:kisik@example.com";

if (publicVapidKey && privateVapidKey) {
  webpush.setVapidDetails(subject, publicVapidKey, privateVapidKey);
}

interface PushBody {
  title?: string;
  body?: string;
  url?: string;
}

// CORS: браузер с GitHub Pages делает preflight OPTIONS перед POST
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(body: string, status = 200, type = "text/plain"): Response {
  return new Response(body, {
    status,
    headers: { ...corsHeaders, "Content-Type": type },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return reply("method not allowed", 405);
  }
  if (!publicVapidKey || !privateVapidKey) {
    return reply("VAPID keys are not configured", 500);
  }

  // Проверка токена самой функцией (verify_jwt можно выключить —
  // preflight тогда доходит, а безопасность сохраняется)
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    return reply("unauthorized", 401);
  }

  const body = (await req.json().catch(() => null)) as PushBody | null;
  if (!body?.title || !body?.body) {
    return reply("bad payload: need title and body", 400);
  }

  // Клиентский JWT: RLS отдаёт только подписки своей пары
  const client = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? "",
    {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    },
  );

  const { data: userData, error: userErr } = await client.auth.getUser();
  if (userErr || !userData.user) {
    return reply("unauthorized", 401);
  }
  const myId = userData.user.id;

  const { data: subs, error } = await client
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth, profile_id");
  if (error) {
    return reply(`subscriptions: ${error.message}`, 500);
  }

  // Свои устройства не будим — пуш уходит только партнёру
  const targets = (subs ?? []).filter((s) => s.profile_id !== myId);
  const payload = JSON.stringify({
    title: body.title,
    body: body.body,
    url: body.url ?? "./",
  });

  const results = await Promise.allSettled(
    targets.map((s) =>
      webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        payload,
      ),
    ),
  );
  const failed = results.filter((r) => r.status === "rejected").length;

  return reply(
    JSON.stringify({ sent: targets.length - failed, failed }),
    200,
    "application/json",
  );
});

// Called once a day by Vercel Cron (vercel.json): one small read, so a Free plan Supabase project counts as active and isn't paused
import { supabase } from "../../../lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!supabase) return new Response("supabase not configured", { status: 503 });
  const { error } = await supabase.from("default_sleeves").select("id").limit(1);
  if (error) return new Response(error.message, { status: 502 });
  return new Response("ok", { headers: { "cache-control": "no-store" } });
}

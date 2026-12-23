import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigins = new Set([
  "https://zayro-web-production.up.railway.app",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

const response = (body: unknown, status = 200, origin?: string | null) => {
  const headers = new Headers({ "Content-Type": "application/json", "Vary": "Origin" });
  if (origin && allowedOrigins.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Headers", "apikey, authorization, content-type");
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  }
  return new Response(JSON.stringify(body), { status, headers });
};

async function digest(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((v) => v.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    if (origin && !allowedOrigins.has(origin)) return response({ error: "Origin not allowed" }, 403);
    return response({ ok: true }, 200, origin);
  }
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405, origin);
  if (origin && !allowedOrigins.has(origin)) return response({ error: "Origin not allowed" }, 403, origin);

  try {
    const raw = await req.text();
    if (raw.length > 12_000) return response({ error: "Payload too large" }, 413, origin);
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return response({ error: "Invalid payload" }, 400, origin);
    }

    // Honeypot: acknowledge quietly without storing bot submissions.
    if (typeof body.website === "string" && body.website.trim()) {
      return response({ accepted: true }, 202, origin);
    }

    const businessName = typeof body.businessName === "string" ? body.businessName.trim() : "";
    const contactName = typeof body.contactName === "string" ? body.contactName.trim().slice(0, 100) : null;
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase().slice(0, 254) : "";
    const phoneRaw = typeof body.phone === "string" ? body.phone.trim() : "";
    const phone = phoneRaw ? phoneRaw.replace(/[^0-9+]/g, "").slice(0, 30) : null;
    const city = typeof body.city === "string" ? body.city.trim().slice(0, 100) : null;
    const source = typeof body.source === "string" ? body.source.trim().slice(0, 80) : "website";
    const preferredChannel = ["email", "whatsapp", "instagram"].includes(body.preferredChannel) ? body.preferredChannel : null;
    const marketingConsent = body.marketingConsent === true;
    const consentSource = marketingConsent ? "zayro_website_form" : null;
    const utm = body.utm && typeof body.utm === "object" && !Array.isArray(body.utm) ? body.utm : {};

    if (businessName.length < 2 || businessName.length > 120) {
      return response({ error: "Informe o nome da barbearia." }, 400, origin);
    }
    if (!email && (!phone || phone.replace(/\D/g, "").length < 8)) {
      return response({ error: "Informe um e-mail ou telefone válido." }, 400, origin);
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return response({ error: "E-mail inválido." }, 400, origin);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const secretMap = Deno.env.get("SUPABASE_SECRET_KEYS");
    const legacyKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const serviceKey = secretMap ? JSON.parse(secretMap).default : legacyKey;
    if (!supabaseUrl || !serviceKey) return response({ error: "Server configuration unavailable" }, 503, origin);

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const ipHash = await digest(forwarded + ":" + serviceKey);
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count, error: rateError } = await admin
      .from("sales_lead_rate_limits")
      .select("id", { count: "exact", head: true })
      .eq("ip_hash", ipHash)
      .gte("created_at", since);
    if (rateError) throw rateError;
    if ((count ?? 0) >= 5) return response({ error: "Limite temporário atingido. Tente novamente mais tarde." }, 429, origin);
    const { error: rateInsertError } = await admin.from("sales_lead_rate_limits").insert({ ip_hash: ipHash });
    if (rateInsertError) throw rateInsertError;

    // Avoid creating duplicate leads when a person submits the form again.
    let existing: { id: string } | null = null;
    if (email) {
      const result = await admin.from("sales_leads").select("id").ilike("email", email).limit(1).maybeSingle();
      if (result.error) throw result.error;
      existing = result.data;
    }
    if (!existing && phone) {
      const result = await admin.from("sales_leads").select("id").eq("phone", phone).limit(1).maybeSingle();
      if (result.error) throw result.error;
      existing = result.data;
    }
    if (existing) return response({ accepted: true, duplicate: true }, 202, origin);

    const { data: lead, error: leadError } = await admin.from("sales_leads").insert({
      business_name: businessName,
      contact_name: contactName,
      email: email || null,
      phone,
      city,
      source,
      preferred_channel: preferredChannel,
      marketing_consent: marketingConsent,
      consent_at: marketingConsent ? new Date().toISOString() : null,
      consent_source: consentSource,
      utm,
    }).select("id").single();
    if (leadError) throw leadError;

    await admin.from("sales_interactions").insert({
      lead_id: lead.id,
      direction: "inbound",
      channel: "web",
      event_type: "lead_created",
      status: "logged",
      metadata: { source, marketing_consent: marketingConsent },
    });

    if (marketingConsent) {
      await admin.from("sales_automation_jobs").insert({
        job_type: "lead_triage",
        payload: { lead_id: lead.id },
        idempotency_key: `lead-triage:${lead.id}`,
      });
    }

    return response({ accepted: true, leadReference: lead.id }, 202, origin);
  } catch (error) {
    console.error("sales-lead-capture failed", error instanceof Error ? error.message : "unknown");
    return response({ error: "Não foi possível registrar seu contato agora." }, 500, origin);
  }
});

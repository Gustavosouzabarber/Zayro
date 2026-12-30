"use client";

import { useEffect, useState } from "react";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { accessReasonMessage, evaluateAccess, type AccessReason } from "@/lib/billing";

type Shop = { id: string; name: string; role: string };
type Day = { weekday: number; label: string; is_closed: boolean; opens_at: string; closes_at: string; slot_interval_minutes: number };
const labels = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
const initialDays = (): Day[] => labels.map((label, weekday) => ({
  weekday, label, is_closed: true, opens_at: "09:00", closes_at: "18:00", slot_interval_minutes: 30
}));

export default function BusinessHoursPage() {
  return <Suspense fallback={<main className="authShell"><div className="authCard">Carregando expediente...</div></main>}><BusinessHoursContent /></Suspense>;
}

function BusinessHoursContent() {
  const params = useSearchParams();
  const [shops, setShops] = useState<Shop[]>([]);
  const [shopId, setShopId] = useState(params.get("shop") || "");
  const [days, setDays] = useState<Day[]>(initialDays());
  const [timezone, setTimezone] = useState("America/Sao_Paulo");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [access, setAccess] = useState<{ allowed: boolean; reason: string } | null>(null);

  useEffect(() => {
    let active = true;
    async function init() {
      if (!supabase) { setLoading(false); return; }
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setNotice("Entre na sua conta ZAYRO para configurar o expediente."); setLoading(false); return; }
      const { data, error } = await supabase.from("shop_members")
        .select("shop_id,role,barbershops(id,name,timezone)").eq("user_id", user.id);
      if (!active) return;
      if (error) setNotice(error.message);
      const list = (data || []).map((x: any) => ({ id: x.barbershops.id, name: x.barbershops.name, role: x.role }));
      setShops(list);
      const selected = list.find(x => x.id === shopId) || list[0];
      if (selected) setShopId(selected.id);
      setLoading(false);
    }
    init();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase || !shopId) return;
      setLoading(true);
      const [hours, shop] = await Promise.all([
        supabase.from("business_hours").select("weekday,is_closed,opens_at,closes_at,slot_interval_minutes").eq("shop_id", shopId),
        supabase.from("barbershops").select("timezone").eq("id", shopId).maybeSingle()
      ]);
      if (!active) return;
      if (hours.error || shop.error) setNotice(hours.error?.message || shop.error?.message || "Falha ao carregar expediente.");
      const next = initialDays().map(d => {
        const saved = (hours.data || []).find(x => x.weekday === d.weekday);
        return saved ? { ...d, ...saved, opens_at: String(saved.opens_at || "09:00").slice(0,5), closes_at: String(saved.closes_at || "18:00").slice(0,5) } : d;
      });
      setDays(next);
      setTimezone(shop.data?.timezone || "America/Sao_Paulo");
      setLoading(false);
    }
    load();
    return () => { active = false; };
  }, [shopId]);

  useEffect(() => {
    let active = true;
    async function checkAccess() {
      if (!supabase || !shopId) return;
      setAccess(null);
      const admin = await supabase.rpc("is_zayro_platform_admin");
      if (!active) return;
      if (admin.data === true) { setAccess({ allowed: true, reason: "platform_admin" }); return; }
      await supabase.rpc("claim_billing_entitlement", { p_shop_id: shopId });
      const { data, error } = await supabase.rpc("zayro_shop_access", { p_shop_id: shopId });
      if (!active) return;
      if (!error && data) { setAccess({ allowed: data.allowed === true, reason: String(data.reason || "no_subscription") }); return; }
      const subs = await supabase.from("subscriptions").select("status,current_period_end").eq("barbershop_id", shopId);
      const decision = evaluateAccess({ subscriptions: subs.data || [] });
      if (active) setAccess({ allowed: decision.allowed, reason: decision.reason });
    }
    checkAccess();
    return () => { active = false; };
  }, [shopId]);

  function updateDay(index: number, patch: Partial<Day>) {
    setDays(current => current.map((d, i) => i === index ? { ...d, ...patch } : d));
  }

  async function save() {
    if (!supabase || !shopId) return;
    setSaving(true); setNotice("");
    const invalid = days.find(d => !d.is_closed && (!d.opens_at || !d.closes_at || d.closes_at <= d.opens_at));
    if (invalid) { setNotice(`Confira os horários de ${invalid.label}: o fechamento deve ser depois da abertura.`); setSaving(false); return; }
    try {
      const rows = days.map(d => ({
        shop_id: shopId, weekday: d.weekday, is_closed: d.is_closed,
        opens_at: d.is_closed ? null : d.opens_at,
        closes_at: d.is_closed ? null : d.closes_at,
        slot_interval_minutes: Number(d.slot_interval_minutes)
      }));
      const { error } = await supabase.from("business_hours").upsert(rows, { onConflict: "shop_id,weekday" });
      if (error) throw error;
      const { error: tzError } = await supabase.from("barbershops").update({ timezone }).eq("id", shopId);
      if (tzError) throw tzError;
      setNotice("Expediente salvo. A página pública já usará estes horários para calcular a disponibilidade.");
    } catch (e) { setNotice(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setSaving(false); }
  }

  if (loading) return <main className="authShell"><div className="authCard"><div className="brand"><span className="mark">Z</span><span>ZAYRO</span></div><p>Carregando expediente...</p></div></main>;
  return <main className="authShell"><section className="hoursCard">
    <div className="brand"><span className="mark">Z</span><span>ZAYRO</span></div>
    <div className="eyebrow">CONFIGURAÇÃO DA UNIDADE</div>
    <h1>Horários de <em>funcionamento</em></h1>
    <p>Defina os dias e períodos em que seus clientes podem agendar.</p>
    {notice && <div className="notice">{notice}</div>}
    {shops.length > 1 && <label>Barbearia<select value={shopId} onChange={e=>setShopId(e.target.value)}>{shops.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
    {!shops.length ? <p>Não encontramos uma barbearia vinculada a esta conta. Entre no sistema e confira seu acesso.</p> : access && !access.allowed ? <>
      <p>{accessReasonMessage(access.reason as AccessReason)}</p>
      <a className="planButton" href="/planos">VER PLANOS E ASSINAR <span>↗</span></a>
    </> : <>
      <label>Fuso horário (IANA)<input value={timezone} onChange={e=>setTimezone(e.target.value)} placeholder="America/Sao_Paulo"/></label>
      <div className="hoursList">{days.map((d,i)=><div className="hoursRow" key={d.weekday}>
        <div className="hoursDay"><b>{d.label}</b><label className="closedToggle"><input type="checkbox" checked={d.is_closed} onChange={e=>updateDay(i,{is_closed:e.target.checked})}/> Fechado</label></div>
        {!d.is_closed && <div className="hoursFields">
          <label>Abre<input type="time" value={d.opens_at} onChange={e=>updateDay(i,{opens_at:e.target.value})}/></label>
          <label>Fecha<input type="time" value={d.closes_at} onChange={e=>updateDay(i,{closes_at:e.target.value})}/></label>
          <label>Intervalo<select value={d.slot_interval_minutes} onChange={e=>updateDay(i,{slot_interval_minutes:Number(e.target.value)})}><option value={15}>15 min</option><option value={20}>20 min</option><option value={30}>30 min</option><option value={45}>45 min</option><option value={60}>60 min</option></select></label>
        </div>}
      </div>)}</div>
      <button onClick={save} disabled={saving}>{saving ? "SALVANDO..." : "SALVAR EXPEDIENTE"}</button>
    </>}
    <a className="hoursBack" href="/">Voltar ao painel</a>
  </section></main>;
}

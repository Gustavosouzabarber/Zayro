"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Service = { id: string; name: string; price: number; duration_minutes: number };
type Barber = { id: string; name: string };
type Catalog = { shop: { name: string; timezone: string }; services: Service[]; barbers: Barber[] };

export default function PublicBookingPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [barberId, setBarberId] = useState("");
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const [slots, setSlots] = useState<string[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase || !slug) { setLoading(false); return; }
      const { data, error } = await supabase.functions.invoke("public-booking", { body: { action: "catalog", slug } });
      if (!active) return;
      if (error || data?.error) setError(data?.error || "Não foi possível carregar esta barbearia.");
      else {
        setCatalog(data as Catalog);
        setServiceId(data.services?.[0]?.id || "");
        setBarberId(data.barbers?.[0]?.id || "");
      }
      setLoading(false);
    }
    load();
    return () => { active = false; };
  }, [slug]);

  useEffect(() => {
    let active = true;
    async function loadSlots() {
      setSlots([]); setTime("");
      if (!supabase || !catalog || !day || !barberId || !serviceId) return;
      setSlotsLoading(true);
      const { data, error } = await supabase.functions.invoke("public-booking", {
        body: { action: "availability", slug, date: day, barber_id: barberId, service_id: serviceId }
      });
      if (!active) return;
      if (error || data?.error) setError(data?.error || "Não foi possível consultar os horários.");
      else { setSlots(data.slots || []); setError(""); }
      setSlotsLoading(false);
    }
    loadSlots();
    return () => { active = false; };
  }, [catalog, day, barberId, serviceId, slug]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setError(""); setSuccess(""); setSending(true);
    try {
      const { data, error } = await supabase.functions.invoke("public-booking", {
        body: { action: "book", slug, name, phone, email, service_id: serviceId, barber_id: barberId, date: day, time, notes }
      });
      if (error || data?.error) throw new Error(data?.error || "Não foi possível concluir o agendamento.");
      const selectedService = catalog?.services.find(x => x.id === serviceId);
      const selectedBarber = catalog?.barbers.find(x => x.id === barberId);
      setSuccess(`Solicitação registrada para ${day.split("-").reverse().join("/")} às ${time}. ${selectedService?.name || ""} com ${selectedBarber?.name || ""}.`);
      setDay(""); setTime(""); setSlots([]); setNotes("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro inesperado. Tente novamente.");
    } finally { setSending(false); }
  }

  const minDate = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  if (loading) return <main className="bookingShell"><div className="bookingCard"><div className="brand"><span className="mark">Z</span><span>ZAYRO</span></div><p>Carregando agenda...</p></div></main>;
  if (!catalog) return <main className="bookingShell"><div className="bookingCard"><div className="brand"><span className="mark">Z</span><span>ZAYRO</span></div><h1>Agendamento indisponível</h1><p>{error || "Não encontramos esta barbearia."}</p></div></main>;

  return <main className="bookingShell"><section className="bookingCard">
    <div className="brand"><span className="mark">Z</span><span>ZAYRO</span></div>
    <div className="eyebrow">AGENDE SEU HORÁRIO</div>
    <h1>{catalog.shop.name}</h1>
    <p className="bookingIntro">Escolha o serviço, profissional e um horário disponível.</p>
    {error && <div className="notice">{error}</div>}
    {success && <div className="bookingSuccess"><b>Solicitação registrada</b><p>{success}</p><small>A barbearia poderá entrar em contato para confirmar os detalhes.</small></div>}
    {(!catalog.services.length || !catalog.barbers.length) ? <p>Esta barbearia ainda não cadastrou serviços e profissionais disponíveis para agendamento.</p> :
    <form className="bookingForm" onSubmit={submit}>
      <label>Seu nome<input value={name} onChange={e=>setName(e.target.value)} required minLength={2} maxLength={100} placeholder="Nome completo"/></label>
      <label>WhatsApp / telefone<input value={phone} onChange={e=>setPhone(e.target.value)} required minLength={8} maxLength={20} placeholder="(11) 99999-9999"/></label>
      <label>E-mail (opcional)<input type="email" value={email} onChange={e=>setEmail(e.target.value)} maxLength={254} placeholder="voce@email.com"/></label>
      <label>Serviço<select value={serviceId} onChange={e=>setServiceId(e.target.value)} required>{catalog.services.map(s=><option key={s.id} value={s.id}>{s.name} · {Number(s.price).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})} · {s.duration_minutes} min</option>)}</select></label>
      <label>Profissional<select value={barberId} onChange={e=>setBarberId(e.target.value)} required>{catalog.barbers.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      <label>Data<input type="date" value={day} min={minDate} onChange={e=>setDay(e.target.value)} required/></label>
      <label>Horários disponíveis
        <select value={time} onChange={e=>setTime(e.target.value)} required disabled={!day || slotsLoading || !slots.length}>
          <option value="">{!day ? "Escolha uma data primeiro" : slotsLoading ? "Consultando horários..." : slots.length ? "Selecione um horário" : "Sem horários disponíveis nesta data"}</option>
          {slots.map(slot=><option key={slot} value={slot}>{slot}</option>)}
        </select>
      </label>
      <label>Observações (opcional)<textarea value={notes} onChange={e=>setNotes(e.target.value)} maxLength={500} rows={3} placeholder="Alguma preferência?"/></label>
      <button disabled={sending || slotsLoading || !time}>{sending ? "ENVIANDO..." : "SOLICITAR AGENDAMENTO ↗"}</button>
    </form>}
    <small className="bookingFoot">Agendamento online · Tecnologia ZAYRO</small>
  </section></main>;
}

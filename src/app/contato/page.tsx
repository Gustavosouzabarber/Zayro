"use client";

import { FormEvent, useState } from "react";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export default function ContactPage() {
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setLoading(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const payload = {
      businessName: String(form.get("businessName") || ""),
      contactName: String(form.get("contactName") || ""),
      email: String(form.get("email") || ""),
      phone: String(form.get("phone") || ""),
      city: String(form.get("city") || ""),
      preferredChannel: String(form.get("preferredChannel") || ""),
      source: "zayro_contact_page",
      marketingConsent: form.get("marketingConsent") === "on",
      website: String(form.get("website") || ""),
    };

    try {
      if (!supabaseUrl || !anonKey) throw new Error("Configuração temporariamente indisponível.");
      const result = await fetch(`${supabaseUrl}/functions/v1/sales-lead-capture`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await result.json();
      if (!result.ok) throw new Error(data.error || "Não foi possível enviar. Tente novamente.");
      setSent(true);
      formElement.reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao enviar. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="plansShell">
      <header className="plansHeader">
        <a className="plansBrand" href="/"><span className="plansMark">Z</span> ZAYRO</a>
        <a className="plansLogin" href="/planos">Ver planos ↗</a>
      </header>
      <section className="plansIntro">
        <span className="eyebrow">FALE COM O ZAYRO</span>
        <h1>Vamos organizar sua <em>barbearia.</em></h1>
        <p>Conte como podemos entrar em contato. Nossa equipe poderá apresentar os recursos e ajudar você a escolher o plano ideal.</p>
      </section>
      <section style={{ maxWidth: 620, margin: "0 auto 64px", padding: 28, border: "1px solid var(--line, #333)", borderRadius: 18, background: "var(--card, #151515)" }}>
        {sent ? (
          <div role="status">
            <h2>Contato recebido!</h2>
            <p>Seus dados foram registrados. Obrigado pelo interesse no ZAYRO.</p>
            <a className="planButton" href="/planos">Conhecer os planos ↗</a>
          </div>
        ) : (
          <form onSubmit={submit} style={{ display: "grid", gap: 14 }}>
            <label>Nome da barbearia<input name="businessName" required minLength={2} maxLength={120} placeholder="Ex.: Barbearia Central" /></label>
            <label>Seu nome<input name="contactName" maxLength={100} placeholder="Como podemos chamar você?" /></label>
            <label>E-mail<input name="email" type="email" placeholder="voce@exemplo.com" /></label>
            <label>WhatsApp<input name="phone" type="tel" placeholder="+55 11 99999-9999" /></label>
            <label>Cidade<input name="city" maxLength={100} placeholder="Sua cidade" /></label>
            <label>Canal de preferência
              <select name="preferredChannel" defaultValue="whatsapp">
                <option value="whatsapp">WhatsApp</option>
                <option value="email">E-mail</option>
                <option value="instagram">Instagram</option>
              </select>
            </label>
            <label style={{ position: "absolute", left: "-10000px" }} aria-hidden="true">
              Não preencha este campo<input name="website" tabIndex={-1} autoComplete="off" />
            </label>
            <label style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 13, lineHeight: 1.5 }}>
              <input type="checkbox" name="marketingConsent" style={{ width: 18, minWidth: 18, marginTop: 2 }} />
              <span>Autorizo o ZAYRO a entrar em contato comigo para apresentar o sistema e enviar informações comerciais. Posso cancelar essa autorização a qualquer momento.</span>
            </label>
            {error && <p role="alert" style={{ color: "#f87171" }}>{error}</p>}
            <button className="planButton" type="submit" disabled={loading}>{loading ? "ENVIANDO..." : "SOLICITAR CONTATO ↗"}</button>
            <small>Seus dados serão usados para responder à sua solicitação. O consentimento para mensagens promocionais é opcional.</small>
          </form>
        )}
      </section>
      <footer className="plansFooter">ZAYRO · GESTÃO INTELIGENTE PARA BARBEARIAS · <a href="/termos">TERMOS</a> · <a href="/privacidade">PRIVACIDADE</a></footer>
    </main>
  );
}

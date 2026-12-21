"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";

export default function Home() {
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [notice,setNotice] = useState("");
  const [busy,setBusy] = useState(false);

  async function signIn(e: React.FormEvent) {
    e.preventDefault(); setNotice("");
    if (!supabase) { setNotice("Configure as variáveis do Supabase para conectar o sistema."); return; }
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    setNotice(error ? error.message : "Login realizado. A próxima etapa é carregar o painel da barbearia.");
  }

  return <main className="shell"><header className="top"><div className="brand"><span className="mark">Z</span><span>ZAYRO</span></div><span className="tag">GESTÃO INTELIGENTE</span></header><section className="hero"><div className="eyebrow">SUA BARBEARIA. NO CONTROLE.</div><h1>Mais gestão.<br/><em>Menos complicação.</em></h1><p>Uma nova forma de organizar sua barbearia, acompanhar sua operação e cuidar de cada cliente.</p><div className="panel"><div className="panelHead"><div><small>ACESSO À PLATAFORMA</small><h2>Bem-vindo de volta</h2></div><span className="status">● SISTEMA</span></div><form onSubmit={signIn}><label>E-mail<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="voce@barbearia.com" required/></label><label>Senha<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Sua senha" required/></label><button disabled={busy}>{busy ? "ENTRANDO..." : "ENTRAR NA PLATAFORMA"} <b>↗</b></button></form>{notice && <div className="notice">{notice}</div>}<div className="panelFoot">AMBIENTE SEGURO · ACESSO AUTENTICADO</div></div></section><footer>© {new Date().getFullYear()} ZAYRO · FEITO PARA QUEM FAZ ACONTECER.</footer></main>;
}

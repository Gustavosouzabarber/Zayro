"use client";

import { FormEvent, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export default function ResetPasswordPage() {
  const [ready, setReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!supabase) { setReady(true); return; }
    // O link do e-mail de recuperação cria uma sessão temporária nesta página.
    supabase.auth.getSession().then(({ data }) => {
      setHasSession(Boolean(data.session));
      setReady(true);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setHasSession(Boolean(session));
      setReady(true);
    });
    return () => subscription.unsubscribe();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    if (password.length < 6) { setNotice("A nova senha precisa ter pelo menos 6 caracteres."); return; }
    if (password !== confirm) { setNotice("As senhas não conferem. Digite a mesma senha nos dois campos."); return; }
    setLoading(true);
    setNotice("");
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) { setNotice(error.message); return; }
    setDone(true);
  }

  return (
    <main className="authShell">
      <div className="authCard">
        <div className="brand"><span className="mark">Z</span><span>ZAYRO</span></div>
        <div className="eyebrow">RECUPERAÇÃO DE ACESSO</div>
        <h1>Nova <em>senha.</em></h1>
        {!ready ? (
          <p>Verificando o link de recuperação...</p>
        ) : done ? (
          <>
            <p>Senha atualizada. Agora é só entrar no painel com a nova senha.</p>
            <a className="planButton" href="/">IR PARA O PAINEL <span>↗</span></a>
          </>
        ) : !hasSession ? (
          <>
            <p>Este link de recuperação não está válido ou já expirou. Volte para a tela de entrada e peça um novo link em “Esqueci minha senha”.</p>
            <a className="planButton" href="/">VOLTAR PARA A ENTRADA <span>↗</span></a>
          </>
        ) : (
          <form onSubmit={submit}>
            <label>Nova senha
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} placeholder="Mínimo de 6 caracteres" autoComplete="new-password" />
            </label>
            <label>Confirmar nova senha
              <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={6} placeholder="Repita a nova senha" autoComplete="new-password" />
            </label>
            <button disabled={loading}>{loading ? "SALVANDO..." : "SALVAR NOVA SENHA"} <b>↗</b></button>
          </form>
        )}
        {notice && <div className="notice">{notice}</div>}
        <small className="fine">ACESSO PROTEGIDO · ZAYRO</small>
      </div>
    </main>
  );
}

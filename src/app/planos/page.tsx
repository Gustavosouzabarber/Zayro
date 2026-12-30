const plans = [
  { name: "Start", price: "49,90", limit: "2 profissionais", description: "Para começar a organizar sua barbearia.", href: "https://pay.kiwify.com.br/Vlouteb" },
  { name: "Pro", price: "99,90", limit: "5 profissionais", description: "Para barbearias com equipe em crescimento.", href: "https://pay.kiwify.com.br/vbjvXPU", featured: true },
  { name: "Business", price: "179,90", limit: "15 profissionais", description: "Para operações maiores e equipes completas.", href: "https://pay.kiwify.com.br/akNJX6F" },
];

export default function PlansPage() {
  return (
    <main className="plansShell">
      <header className="plansHeader">
        <a className="plansBrand" href="/"><span className="plansMark">Z</span> ZAYRO</a>
        <a className="plansLogin" href="/">Já tenho conta ↗</a>
      </header>
      <section className="plansIntro">
        <span className="eyebrow">PLANOS ZAYRO</span>
        <h1>Mais controle para sua <em>barbearia.</em></h1>
        <p>Escolha o plano ideal para organizar sua operação. Cobrança mensal recorrente, com cancelamento quando quiser.</p>
      </section>
      <section className="plansGrid">
        {plans.map((plan) => (
          <article className={plan.featured ? "planCard planFeatured" : "planCard"} key={plan.name}>
            {plan.featured && <span className="planTag">MAIS ESCOLHIDO</span>}
            <h2>{plan.name}</h2>
            <p className="planDescription">{plan.description}</p>
            <div className="planPrice"><small>R$</small> {plan.price}<span>/mês</span></div>
            <div className="planLimit">Até <strong>{plan.limit}</strong></div>
            <a className="planButton" href={plan.href}>ASSINAR PLANO <span>↗</span></a>
            <small className="planBilling">Pagamento processado com segurança pela Kiwify.</small>
          </article>
        ))}
      </section>
      <p className="plansGuarantee">Todos os planos incluem garantia de 7 dias. Consulte as condições no checkout.</p>
      <p style={{ textAlign: "center", margin: "18px auto 36px" }}>Quer conhecer o sistema antes? <a href="/contato" style={{ textDecoration: "underline" }}>Solicite uma apresentação ↗</a></p>
      <footer className="plansFooter">ZAYRO · GESTÃO INTELIGENTE PARA BARBEARIAS · <a href="/termos">TERMOS</a> · <a href="/privacidade">PRIVACIDADE</a></footer>
    </main>
  );
}

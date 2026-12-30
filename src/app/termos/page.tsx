export const metadata = {
  title: "Termos de Uso | ZAYRO",
  description: "Termos de Uso do ZAYRO, sistema de gestão para barbearias.",
};

export default function TermsPage() {
  return (
    <main className="plansShell">
      <header className="plansHeader">
        <a className="plansBrand" href="/"><span className="plansMark">Z</span> ZAYRO</a>
        <a className="plansLogin" href="/planos">Ver planos ↗</a>
      </header>
      <article className="legalCard">
        <span className="eyebrow">ZAYRO</span>
        <h1>Termos de Uso</h1>
        <p className="legalDraft">
          Minuta para revisão — este texto ainda será revisado antes do início das vendas
          e pode mudar. Última atualização desta minuta: 30 de dezembro de 2026.
        </p>

        <h2>1. O que é o ZAYRO</h2>
        <p>
          O ZAYRO é um sistema online de gestão para barbearias: agenda, clientes,
          profissionais, serviços, financeiro, estoque, comissões e página pública de
          agendamento. Ao criar uma conta e usar o sistema, você concorda com estes termos.
        </p>

        <h2>2. Conta e responsabilidade</h2>
        <p>
          Você é responsável pelas informações cadastradas na sua conta, pela guarda da sua
          senha e por tudo o que for feito com o seu acesso. Use um e-mail que você controla:
          é por ele que vinculamos sua assinatura e recuperamos seu acesso.
        </p>

        <h2>3. Planos, cobrança e cancelamento</h2>
        <p>
          Os planos são mensais e recorrentes, cobrados pela Kiwify nos valores exibidos na
          página de planos. A assinatura libera o painel enquanto o período pago estiver
          vigente. Você pode cancelar quando quiser pelo canal de pagamento; o acesso
          continua até o fim do período já pago. Reembolso e garantia seguem as condições
          exibidas no checkout da Kiwify no momento da compra.
        </p>
        <p>
          Se uma cobrança não for confirmada (cartão recusado, boleto ou Pix não pago), o
          acesso ao painel pode ser suspenso ao fim do período pago, sem apagar seus dados.
          Regularizado o pagamento, o acesso volta.
        </p>

        <h2>4. Limites do plano</h2>
        <p>
          Cada plano tem um limite de profissionais cadastrados, exibido na página de
          planos. Para ampliar o limite, é preciso mudar para um plano maior.
        </p>

        <h2>5. Seus dados e os dados dos seus clientes</h2>
        <p>
          Os dados que você cadastra (clientes, agenda, financeiro) são seus. Você é
          responsável por ter base legal para cadastrar dados de terceiros, como nome e
          telefone dos seus clientes, e por usá-los de acordo com a LGPD. Como tratamos
          esses dados está descrito na nossa <a href="/privacidade">Política de Privacidade</a>.
        </p>

        <h2>6. Disponibilidade</h2>
        <p>
          Trabalhamos para manter o sistema no ar, mas podem ocorrer interrupções para
          manutenção ou por falha de fornecedores. Não garantimos disponibilidade
          ininterrupta. Recomendamos manter suas informações essenciais também fora do
          sistema.
        </p>

        <h2>7. Uso aceitável</h2>
        <p>
          Não use o ZAYRO para atividades ilegais, para tentar acessar dados de outras
          barbearias ou para prejudicar o funcionamento do sistema. Contas que violarem
          estes termos podem ser suspensas.
        </p>

        <h2>8. Mudanças nestes termos</h2>
        <p>
          Podemos atualizar estes termos. Mudanças relevantes serão comunicadas pelo
          sistema ou pelo e-mail da conta antes de valerem para assinaturas em andamento.
        </p>

        <h2>9. Contato</h2>
        <p>
          Dúvidas sobre estes termos: use a <a href="/contato">página de contato</a>.
        </p>
      </article>
      <footer className="plansFooter">
        ZAYRO · GESTÃO INTELIGENTE PARA BARBEARIAS · <a href="/termos">TERMOS</a> · <a href="/privacidade">PRIVACIDADE</a>
      </footer>
    </main>
  );
}

export const metadata = {
  title: "Política de Privacidade | ZAYRO",
  description: "Como o ZAYRO trata dados pessoais, em linguagem simples (LGPD).",
};

export default function PrivacyPage() {
  return (
    <main className="plansShell">
      <header className="plansHeader">
        <a className="plansBrand" href="/"><span className="plansMark">Z</span> ZAYRO</a>
        <a className="plansLogin" href="/planos">Ver planos ↗</a>
      </header>
      <article className="legalCard">
        <span className="eyebrow">ZAYRO</span>
        <h1>Política de Privacidade</h1>
        <p className="legalDraft">
          Minuta para revisão — este texto ainda será revisado antes do início das vendas
          e pode mudar. Última atualização desta minuta: 30 de dezembro de 2026.
        </p>

        <h2>Resumo em linguagem simples</h2>
        <p>
          O ZAYRO guarda os dados necessários para a barbearia funcionar no sistema:
          conta do dono, dados da barbearia e os registros que a própria barbearia
          cadastra (clientes, agenda, financeiro). Não vendemos dados pessoais e não
          usamos os dados dos clientes da barbearia para publicidade.
        </p>

        <h2>Quais dados tratamos</h2>
        <ul>
          <li><strong>Conta:</strong> e-mail e senha (a senha fica criptografada no provedor de autenticação; nós não vemos sua senha).</li>
          <li><strong>Barbearia:</strong> nome, horários de funcionamento e configurações.</li>
          <li><strong>Operação:</strong> clientes (nome, telefone, e-mail), profissionais, serviços, agendamentos, lançamentos financeiros, estoque e comissões cadastrados pela barbearia.</li>
          <li><strong>Assinatura:</strong> plano, situação do pagamento e e-mail da compra. Os dados do cartão ficam com a Kiwify, não com o ZAYRO.</li>
          <li><strong>Contato comercial:</strong> dados enviados no formulário de contato, usados só para responder e apresentar o sistema; comunicações de marketing só com consentimento.</li>
        </ul>

        <h2>Para que usamos</h2>
        <p>
          Para prestar o serviço (painel, agenda pública, cobrança da assinatura),
          proteger as contas, dar suporte e cumprir obrigações legais. A base legal é,
          principalmente, a execução do contrato com a barbearia assinante.
        </p>

        <h2>Quem mais trata os dados</h2>
        <p>
          Usamos fornecedores de infraestrutura e pagamento, como Supabase (banco de
          dados e autenticação), a hospedagem da aplicação e a Kiwify (cobrança). Cada
          um trata os dados apenas para viabilizar o serviço.
        </p>

        <h2>Responsabilidade da barbearia</h2>
        <p>
          Em relação aos dados dos clientes finais, a barbearia é a controladora: é ela
          quem decide cadastrar e usar nome, telefone e histórico de atendimento, e deve
          fazer isso de acordo com a LGPD. O ZAYRO atua como operador desses dados,
          seguindo as instruções da barbearia no uso do sistema.
        </p>

        <h2>Segurança e isolamento</h2>
        <p>
          Cada barbearia só acessa os próprios dados, com regras de isolamento no banco
          de dados e acesso autenticado. Nenhum sistema é 100% seguro; em caso de
          incidente relevante, comunicaremos os afetados conforme a LGPD.
        </p>

        <h2>Por quanto tempo guardamos</h2>
        <p>
          Enquanto a conta existir e pelo prazo necessário a obrigações legais e fiscais.
          Ao encerrar a conta, os dados operacionais podem ser excluídos após esse prazo.
        </p>

        <h2>Seus direitos (LGPD)</h2>
        <p>
          Você pode pedir confirmação de tratamento, acesso, correção, exclusão e
          portabilidade dos seus dados, além de revogar consentimentos. Clientes finais
          devem procurar primeiro a barbearia onde se cadastraram. Para falar com o
          ZAYRO, use a <a href="/contato">página de contato</a>.
        </p>

        <h2>Mudanças nesta política</h2>
        <p>
          Podemos atualizar esta política. Mudanças relevantes serão comunicadas pelo
          sistema ou pelo e-mail da conta.
        </p>
      </article>
      <footer className="plansFooter">
        ZAYRO · GESTÃO INTELIGENTE PARA BARBEARIAS · <a href="/termos">TERMOS</a> · <a href="/privacidade">PRIVACIDADE</a>
      </footer>
    </main>
  );
}

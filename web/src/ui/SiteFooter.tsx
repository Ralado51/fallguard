/** Rodapé consistente: aviso em texto + links para o repositório público (sem caminhos internos). */
const REPO = "https://github.com/Ralado51/fallguard";

export function SiteFooter() {
  return (
    <footer className="fg-footer">
      <p>
        FallGuard — protótipo experimental em modo de teste. Não é dispositivo médico, não previne quedas, não aciona
        emergência real e não substitui supervisão. Sem validação clínica.
      </p>
      <p className="fg-footer-meta">
        Nome de trabalho ·{" "}
        <a className="fg-link" href={`${REPO}/blob/main/docs/LIMITATIONS.md`} rel="noopener noreferrer">
          Limitações
        </a>{" "}
        ·{" "}
        <a className="fg-link" href={`${REPO}/blob/main/README.md`} rel="noopener noreferrer">
          README
        </a>{" "}
        ·{" "}
        <a className="fg-link" href={REPO} rel="noopener noreferrer">
          Repositório no GitHub
        </a>
      </p>
    </footer>
  );
}

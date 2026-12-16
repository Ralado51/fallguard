/** Rodapé consistente (somente texto: não altera a ordem de foco/teclado das páginas). */
export function SiteFooter() {
  return (
    <footer className="fg-footer">
      <p>
        FallGuard — protótipo experimental em modo de teste. Não é dispositivo médico, não previne quedas, não aciona
        emergência real e não substitui supervisão. Sem validação clínica.
      </p>
      <p className="fg-footer-meta">Nome de trabalho · requisitos em docs/PRD.md · limitações em docs/LIMITATIONS.md</p>
    </footer>
  );
}

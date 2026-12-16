/** Cabeçalho escuro-teal compartilhado: logo + navegação principal (mesma em todas as rotas). */
import { Brand } from "./Brand";

const LINKS = [
  { href: "/", label: "Início" },
  { href: "/demo", label: "Demonstração" },
  { href: "/care", label: "Cuidador" },
  { href: "/monitor", label: "Monitor" },
  { href: "/benchmark", label: "Benchmark" },
];

export function SiteHeader() {
  const path = location.pathname.replace(/\/$/, "") || "/";
  return (
    <header className="fg-site-header">
      <div className="fg-site-header-inner">
        <Brand tone="light" />
        <nav aria-label="Navegação principal">
          <ul className="fg-nav">
            {LINKS.map((l) => {
              const active = l.href === "/" ? path === "/" : path === l.href || path.startsWith(`${l.href}/`);
              return (
                <li key={l.href}>
                  <a
                    className="fg-nav-link"
                    href={l.href}
                    aria-current={active ? "page" : undefined}
                  >
                    {l.label}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </header>
  );
}

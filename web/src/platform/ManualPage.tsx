/**
 * rc37: /manual — manual do usuário visual (PT/EN), no visual da plataforma.
 * O mesmo print serve PT e EN; só os textos das anotações SVG e a lista numerada mudam.
 */
import { useState } from "react";
import { loadSession, type DemoSession } from "../api";
import { useI18n } from "../i18n/useI18n";
import { PlatformFooter } from "./PlatformFooter";
import { PlatformHeader } from "./PlatformHeader";
import {
  MANUAL_EN,
  MANUAL_FIGURES,
  MANUAL_PT,
  type ManualBlock,
  type ManualDoc,
  type ManualFigureId,
} from "./manualContent";
import "./platform.css";

function AnnotatedFigure({ id, doc, en }: { id: ManualFigureId; doc: ManualDoc; en: boolean }) {
  const fig = MANUAL_FIGURES[id];
  const W = fig.width + fig.pad.l + fig.pad.r;
  const H = fig.height + fig.pad.t + fig.pad.b;
  const alt = en ? fig.altEn : fig.altPt;
  const caption = en ? fig.captionEn : fig.captionPt;
  const labelWidth = (text: string) => Math.min(360, Math.max(160, text.length * 8.4 + 32));
  const labelHeight = 36;
  return (
    <figure className="manual-figure" data-testid={`manual-figure-${id}`}>
      <div className="manual-canvas" style={{ aspectRatio: `${W} / ${H}` }}>
        <img
          src={fig.src}
          alt={alt}
          width={fig.width}
          height={fig.height}
          loading="lazy"
          style={{
            position: "absolute",
            left: `${(fig.pad.l / W) * 100}%`,
            top: `${(fig.pad.t / H) * 100}%`,
            width: `${(fig.width / W) * 100}%`,
            height: `${(fig.height / H) * 100}%`,
          }}
        />
        <svg className="manual-svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <marker id={`manual-arrow-${id}`} markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
              <path d="M0,0 L0,6 L9,3 z" fill="#0d5c61" />
            </marker>
          </defs>
          {fig.annotations.map((a) => {
            const text = en ? a.en : a.pt;
            const w = labelWidth(text);
            const h = labelHeight;
            const cx = a.lx + w / 2;
            const cy = a.ly + h / 2;
            let sx = cx;
            let sy = cy;
            if (a.ty < a.ly) sy = a.ly;
            else if (a.ty > a.ly + h) sy = a.ly + h;
            else if (a.tx > a.lx + w) sx = a.lx + w;
            else if (a.tx < a.lx) sx = a.lx;
            return (
              <g key={a.n} data-testid={`manual-annotation-${id}-${a.n}`}>
                <line x1={sx} y1={sy} x2={a.tx} y2={a.ty} stroke="#ffffff" strokeWidth="6" strokeOpacity="0.9" />
                <line x1={sx} y1={sy} x2={a.tx} y2={a.ty} stroke="#0d5c61" strokeWidth="3" markerEnd={`url(#manual-arrow-${id})`} />
                <circle cx={a.tx} cy={a.ty} r="16" fill="#0d5c61" stroke="#ffffff" strokeWidth="2" />
                <text x={a.tx} y={a.ty + 5.5} textAnchor="middle" fontSize="16" fontWeight="700" fill="#ffffff">
                  {a.n}
                </text>
                <g className="manual-annotation-label">
                  <rect x={a.lx} y={a.ly} width={w} height={h} rx="8" fill="#052b2e" stroke="#8ff7ec" strokeWidth="1.5" />
                  <text x={a.lx + 12} y={a.ly + 23} fontSize="16" fontWeight="600" fill="#ffffff">
                    {text}
                  </text>
                </g>
              </g>
            );
          })}
        </svg>
      </div>
      <figcaption>{caption}</figcaption>
      <ol className="manual-notes" aria-label={doc.notesTitle}>
        {fig.annotations.map((a) => (
          <li key={a.n}>
            <span className="manual-note-num">{a.n}</span> {en ? a.en : a.pt}
          </li>
        ))}
      </ol>
    </figure>
  );
}

function Diagram({ kind, doc }: { kind: "connect" | "incident"; doc: ManualDoc }) {
  const d = doc.diagrams[kind];
  return (
    <div className="manual-diagram" role="group" aria-label={d.aria} data-testid={`manual-diagram-${kind}`}>
      <strong className="manual-diagram-title">{d.title}</strong>
      <ol className="manual-diagram-steps">
        {d.steps.map((step, i) => (
          <li key={i} className="manual-diagram-step">
            <span className="manual-diagram-box">{step}</span>
            {i < d.steps.length - 1 && (
              <span className="manual-diagram-arrow" aria-hidden="true">
                →
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

function BlockView({ block, doc, en }: { block: ManualBlock; doc: ManualDoc; en: boolean }) {
  if (block.t === "p") return <p className="manual-p">{block.text}</p>;
  if (block.t === "warning") return <p className="manual-warning" role="note">{block.text}</p>;
  if (block.t === "ul") {
    return (
      <ul className="manual-list">
        {block.items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    );
  }
  if (block.t === "ol") {
    return (
      <ol className="manual-steps-list">
        {block.items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ol>
    );
  }
  if (block.t === "figure") return <AnnotatedFigure id={block.id} doc={doc} en={en} />;
  if (block.t === "diagram") return <Diagram kind={block.kind} doc={doc} />;
  if (block.t === "sub") {
    return (
      <section id={block.id} className="manual-sub" data-testid={`manual-sub-${block.id}`}>
        <h3>{block.title}</h3>
        {block.blocks.map((b, i) => (
          <BlockView key={i} block={b} doc={doc} en={en} />
        ))}
      </section>
    );
  }
  return (
    <ul className="manual-links">
      {block.items.map((item) => {
        const external = item.href.startsWith("http");
        return (
          <li key={item.href}>
            <a
              className="underline underline-offset-4"
              href={item.href}
              {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            >
              {item.label}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

export function ManualPage() {
  const { lang, t } = useI18n();
  const en = lang === "en";
  const doc = en ? MANUAL_EN : MANUAL_PT;
  const [session] = useState<DemoSession | null>(() => loadSession());
  return (
    <div className="fg-app min-h-screen bg-paper text-ink">
      <a className="skip-link" href="#conteudo">{t("skip")}</a>
      <PlatformHeader session={session} active="manual" />
      <main id="conteudo" tabIndex={-1} className="mx-auto flex max-w-[1180px] flex-col gap-6 px-4 pt-6 pb-14 md:px-8 md:pt-8" data-testid="manual-page">
        <div className="flex flex-col gap-1.5">
          <h1 style={{ fontSize: "clamp(28px, 3vw, 32px)", lineHeight: 1.15, fontWeight: 600, letterSpacing: "-0.025em" }}>{doc.title}</h1>
          <p className="fg-muted">{doc.subtitle}</p>
          <p className="manual-warning" role="note" data-testid="manual-warning">{doc.warning}</p>
        </div>

        <nav className="manual-toc" aria-label={doc.tocTitle} data-testid="manual-toc">
          <h2>{doc.tocTitle}</h2>
          <ol>
            {doc.toc.map((item) => (
              <li key={item.id}>
                <a href={`#${item.id}`}>{item.label}</a>
              </li>
            ))}
          </ol>
        </nav>

        {doc.sections.map((section) => (
          <section key={section.id} id={section.id} className="manual-section" data-testid={`manual-section-${section.id}`}>
            <h2>{section.title}</h2>
            {section.blocks.map((block, i) => (
              <BlockView key={i} block={block} doc={doc} en={en} />
            ))}
          </section>
        ))}

        <PlatformFooter />
      </main>
    </div>
  );
}

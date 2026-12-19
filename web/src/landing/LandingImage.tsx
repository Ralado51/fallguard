/** rc20: imagem da landing em <picture> AVIF + WebP (mesma origem; sem CDN), com alt + aviso de IA. */
import { useI18n } from "../i18n/useI18n";
import { LANDING_IMAGES, type LandingSlot } from "./images";

export function LandingImage({
  slot,
  className = "",
  eager = false,
}: {
  slot: LandingSlot;
  className?: string;
  eager?: boolean;
}) {
  const { t } = useI18n();
  const img = LANDING_IMAGES[slot];
  const base = `/images/landing/${img.slug}`;
  const alt = `${t(img.altKey)} ${t("landing.image.ai_note")}`;
  return (
    <picture className="block size-full">
      <source
        type="image/avif"
        srcSet={`${base}-sm.avif ${img.mobileWidth}w, ${base}.avif ${img.width}w`}
        sizes={img.sizes}
      />
      <source
        type="image/webp"
        srcSet={`${base}-sm.webp ${img.mobileWidth}w, ${base}.webp ${img.width}w`}
        sizes={img.sizes}
      />
      <img
        src={`${base}.webp`}
        alt={alt}
        width={img.width}
        height={img.height}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={eager ? "high" : undefined}
        className={`size-full object-cover ${className}`}
        style={{ objectPosition: img.objectPosition }}
        data-testid={`landing-image-${slot}`}
      />
    </picture>
  );
}

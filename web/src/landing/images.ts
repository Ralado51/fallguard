/** rc20: mapa slot → arquivo/dimensões (production_assets/asset-manifest.json + manifesto visual). */
export type LandingSlot =
  | "hero"
  | "how1"
  | "how2"
  | "how3"
  | "how4"
  | "case1"
  | "case2"
  | "case3"
  | "case4"
  | "case5";

export interface LandingImageSpec {
  slug: string;
  /** Dimensões intrínsecas do arquivo desktop (width/height do <img>, sem salto de layout). */
  width: number;
  height: number;
  mobileWidth: number;
  objectPosition: string;
  altKey: string;
  sizes: string;
}

const HERO_SIZES = "(max-width: 767px) 100vw, 46vw";
const HOW_SIZES = "(max-width: 767px) 92vw, 560px";
const CASE_SIZES = "(max-width: 767px) 100vw, (max-width: 1279px) 50vw, 33vw";

export const LANDING_IMAGES: Record<LandingSlot, LandingImageSpec> = {
  hero: { slug: "fg-01-hero-person-walking", width: 864, height: 960, mobileWidth: 716, objectPosition: "center", altKey: "landing.alt.hero", sizes: HERO_SIZES },
  how1: { slug: "fg-02-how1-mobility-gait-stairs", width: 1024, height: 1024, mobileWidth: 716, objectPosition: "center", altKey: "landing.alt.how1", sizes: HOW_SIZES },
  how2: { slug: "fg-03-how2-vision-body-landmarks-conceptual", width: 1024, height: 1024, mobileWidth: 716, objectPosition: "center", altKey: "landing.alt.how2", sizes: HOW_SIZES },
  how3: { slug: "fg-04-how3-multimodal-fusion-gap-conceptual", width: 1024, height: 1024, mobileWidth: 716, objectPosition: "center", altKey: "landing.alt.how3", sizes: HOW_SIZES },
  how4: { slug: "fg-05-how4-caregiver-reviewing-info", width: 1024, height: 1024, mobileWidth: 716, objectPosition: "center", altKey: "landing.alt.how4", sizes: HOW_SIZES },
  case1: { slug: "fg-06-case1-smartphone-motion-sensor", width: 832, height: 1080, mobileWidth: 716, objectPosition: "center 35%", altKey: "landing.alt.case1", sizes: CASE_SIZES },
  case2: { slug: "fg-07-case2-ambient-camera-discreet", width: 832, height: 1080, mobileWidth: 716, objectPosition: "center 35%", altKey: "landing.alt.case2", sizes: CASE_SIZES },
  case3: { slug: "fg-08-case3-smartwatch-no-signal-gap", width: 832, height: 1080, mobileWidth: 716, objectPosition: "center 35%", altKey: "landing.alt.case3", sizes: CASE_SIZES },
  case4: { slug: "fg-09-case4-trust-accompaniment-family", width: 832, height: 1080, mobileWidth: 716, objectPosition: "center 35%", altKey: "landing.alt.case4", sizes: CASE_SIZES },
  case5: { slug: "fg-10-case5-fallguard-edge-esp32c3-gy521", width: 832, height: 1080, mobileWidth: 716, objectPosition: "center 35%", altKey: "landing.alt.case5", sizes: CASE_SIZES },
};

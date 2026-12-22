export interface TenantSlide {
  src: string;
  alt?: string;
  title?: string;
}

export interface TenantTheme {
  /** Overall page canvas background */
  background: string;
  /** Main card & bottom bar background */
  surface: string;
  /** Completed history panel background */
  surfaceMuted: string;
  /** Primary accent color (pickup bell, active order number, highlight fade start) */
  accent: string;
  /** Primary text color */
  textPrimary: string;
  /** Secondary / muted text color */
  textSecondary: string;
  /** Subtle divider & border color */
  border: string;
  /** Fallback logo badge background when no logo image is provided */
  logoBadgeBg: string;
  /** Fallback logo badge text color */
  logoBadgeText: string;
  /** Weather icon accent color */
  weatherAccent: string;
  /** Hero carousel outer border color */
  carouselBorder: string;
}

export interface TenantLabels {
  pickupTitle: string;
  pickupSubtitle: string;
  weatherTemp: string;
  weatherLocation: string;
}

export interface TenantConfigInput {
  id?: string;
  brandName?: string;
  brandSubtitle?: string;
  showBrandName?: boolean;
  logo?: string;
  logoFallbackText?: string;
  pageTitle?: string;
  slideIntervalMs?: number;
  slideFit?: 'cover' | 'contain';
  slides?: TenantSlide[];
  theme?: Partial<TenantTheme>;
  labels?: Partial<TenantLabels>;
}

export interface ResolvedTenantConfig {
  id: string;
  brandName: string;
  brandSubtitle: string;
  showBrandName: boolean;
  logo: string;
  logoFallbackText: string;
  pageTitle: string;
  slideIntervalMs: number;
  slideFit: 'cover' | 'contain';
  slides: TenantSlide[];
  theme: TenantTheme;
  labels: TenantLabels;
}

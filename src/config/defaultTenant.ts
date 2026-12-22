import type { ResolvedTenantConfig, TenantConfigInput } from '../types/tenant';

export const DEFAULT_TENANT: ResolvedTenantConfig = {
  id: 'default',
  brandName: 'QMS Display',
  brandSubtitle: '',
  showBrandName: true,
  logo: '',
  logoFallbackText: 'Q',
  pageTitle: 'QMS Display - 叫號看板',
  slideIntervalMs: 10000,
  slideFit: 'cover',
  slides: [
    {
      src: '/slides/01-carbonara.jpg',
      alt: 'Creamy carbonara pasta',
      title: 'Creamy Carbonara',
    },
    {
      src: '/slides/02-garden-bowl.jpg',
      alt: 'Fresh salad plate',
      title: 'Fresh Garden Bowl',
    },
    {
      src: '/slides/03-cheese-pizza.jpg',
      alt: 'Cheese pizza',
      title: 'Cheese Pizza',
    },
    {
      src: '/slides/04-chef-special.jpg',
      alt: 'Healthy food platter',
      title: 'Chef Special',
    },
  ],
  theme: {
    background: '#F8F7F2',
    surface: '#FFFFFF',
    surfaceMuted: '#E8E6E1',
    accent: '#22C55E',
    textPrimary: '#1A1A1A',
    textSecondary: '#999999',
    border: '#EFEBE4',
    logoBadgeBg: '#3D2B1F',
    logoBadgeText: '#FFFFFF',
    weatherAccent: '#EE7623',
    carouselBorder: '#FFFFFF',
  },
  labels: {
    pickupTitle: '請取餐',
    pickupSubtitle: 'PICKUP',
    weatherTemp: '26°C',
    weatherLocation: '台北市 · 晴時多雲',
  },
};

export function resolveTenantConfig(
  slug: string,
  input?: TenantConfigInput | null,
): ResolvedTenantConfig {
  const safeInput = input || {};
  const brandName = (safeInput.brandName || '').trim() || DEFAULT_TENANT.brandName;
  const fallbackChar = brandName.charAt(0).toUpperCase() || DEFAULT_TENANT.logoFallbackText;
  const slides =
    Array.isArray(safeInput.slides) && safeInput.slides.length > 0
      ? safeInput.slides
          .filter((s) => s && typeof s.src === 'string' && s.src.trim().length > 0)
          .map((s, idx) => ({
            src: s.src.trim(),
            alt: (s.alt || s.title || `${brandName} slide ${idx + 1}`).trim(),
            title: (s.title || '').trim(),
          }))
      : DEFAULT_TENANT.slides;

  const rawInterval = safeInput.slideIntervalMs;
  const slideIntervalMs =
    typeof rawInterval === 'number' && rawInterval >= 2000 && rawInterval <= 120000
      ? rawInterval
      : DEFAULT_TENANT.slideIntervalMs;

  return {
    id: (safeInput.id || slug || DEFAULT_TENANT.id).trim(),
    brandName,
    brandSubtitle: (safeInput.brandSubtitle || '').trim(),
    showBrandName: safeInput.showBrandName !== false,
    logo: (safeInput.logo || '').trim(),
    logoFallbackText: (safeInput.logoFallbackText || fallbackChar).trim().slice(0, 3),
    pageTitle: (safeInput.pageTitle || `${brandName} - 叫號看板`).trim(),
    slideIntervalMs,
    slideFit: safeInput.slideFit === 'contain' ? 'contain' : 'cover',
    slides: slides.length > 0 ? slides : DEFAULT_TENANT.slides,
    theme: {
      ...DEFAULT_TENANT.theme,
      ...(safeInput.theme || {}),
    },
    labels: {
      ...DEFAULT_TENANT.labels,
      ...(safeInput.labels || {}),
    },
  };
}

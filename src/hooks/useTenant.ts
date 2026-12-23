import { useState, useEffect } from 'react';
import type { ResolvedTenantConfig, TenantConfigInput, TenantTheme } from '../types/tenant';
import { DEFAULT_TENANT, resolveTenantConfig } from '../config/defaultTenant';

const VALID_SLUG_REGEX = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export function isKeypadRoute(pathname: string): boolean {
  const cleaned = (pathname || '/').replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!cleaned) return false;
  const parts = cleaned.split('/');
  if (parts.length === 1 && parts[0] === 'keypad') return true;
  if (parts.length === 2 && parts[1] === 'keypad') return true;
  return false;
}

export function parseTenantSlug(pathname: string): { slug: string; isValid: boolean } {
  const cleaned = (pathname || '/').replace(/^\/+|\/+$/g, '');
  if (!cleaned || cleaned.toLowerCase() === 'index.html') {
    return { slug: 'default', isValid: true };
  }

  // Use the first path segment as the client English slug (e.g. /teatop -> teatop, /teatop/keypad -> teatop)
  const firstSegment = cleaned.split('/')[0].toLowerCase();
  if (firstSegment === 'default' || firstSegment === 'keypad') {
    return { slug: 'default', isValid: true };
  }

  return {
    slug: firstSegment,
    isValid: VALID_SLUG_REGEX.test(firstSegment),
  };
}

function hexToRgbString(color: string, fallback: string): string {
  const value = (color || '').trim();

  // Handle #RGB or #RRGGBB
  const hexMatch = value.match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
  if (hexMatch) {
    let hex = hexMatch[1];
    if (hex.length === 3) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return `${r}, ${g}, ${b}`;
  }

  // Handle rgb(r, g, b) or rgba(r, g, b, a)
  const rgbMatch = value.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i);
  if (rgbMatch) {
    return `${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}`;
  }

  return fallback;
}

export function applyTenantTheme(theme: TenantTheme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement.style;

  root.setProperty('--theme-bg', theme.background);
  root.setProperty('--theme-surface', theme.surface);
  root.setProperty('--theme-surface-muted', theme.surfaceMuted);
  root.setProperty('--theme-accent', theme.accent);
  root.setProperty('--theme-accent-rgb', hexToRgbString(theme.accent, '34, 197, 94'));
  root.setProperty('--theme-text', theme.textPrimary);
  root.setProperty('--theme-text-rgb', hexToRgbString(theme.textPrimary, '26, 26, 26'));
  root.setProperty('--theme-text-secondary', theme.textSecondary);
  root.setProperty('--theme-border', theme.border);
  root.setProperty('--theme-logo-bg', theme.logoBadgeBg);
  root.setProperty('--theme-logo-text', theme.logoBadgeText);
  root.setProperty('--theme-weather-accent', theme.weatherAccent);
  root.setProperty('--theme-weather-accent-rgb', hexToRgbString(theme.weatherAccent, '238, 118, 35'));
  root.setProperty('--theme-carousel-border', theme.carouselBorder);
}

export type TenantLoadStatus = 'loading' | 'ready' | 'not-found';

export interface UseTenantResult {
  slug: string;
  status: TenantLoadStatus;
  tenant: ResolvedTenantConfig;
}

export function useTenant(): UseTenantResult {
  const [pathname, setPathname] = useState(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/',
  );

  useEffect(() => {
    const handlePopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const { slug, isValid } = parseTenantSlug(pathname);

  const [state, setState] = useState<{
    slug: string;
    status: TenantLoadStatus;
    tenant: ResolvedTenantConfig;
  }>(() => ({
    slug,
    status: slug === 'default' ? 'ready' : isValid ? 'loading' : 'not-found',
    tenant: DEFAULT_TENANT,
  }));

  useEffect(() => {
    if (!isValid) {
      setState({ slug, status: 'not-found', tenant: DEFAULT_TENANT });
      return;
    }

    let cancelled = false;

    if (slug === 'default') {
      setState({ slug, status: 'ready', tenant: DEFAULT_TENANT });
    } else {
      setState((prev) => ({
        slug,
        status: 'loading',
        tenant: prev.slug === slug ? prev.tenant : DEFAULT_TENANT,
      }));
    }

    const configUrl = `/tenants/${encodeURIComponent(slug)}/config.json`;

    fetch(configUrl)
      .then((res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const contentType = res.headers.get('content-type') || '';
        // Guard against SPA HTML fallback returning 200 OK for missing config.json
        if (contentType && contentType.indexOf('text/html') !== -1) {
          throw new Error('Unexpected HTML response for tenant config');
        }
        return res.text().then((text) => JSON.parse(text) as TenantConfigInput);
      })
      .then((data) => {
        if (cancelled) return;
        const resolved = resolveTenantConfig(slug, data);
        setState({ slug, status: 'ready', tenant: resolved });
      })
      .catch(() => {
        if (cancelled) return;
        if (slug === 'default') {
          setState({ slug, status: 'ready', tenant: DEFAULT_TENANT });
        } else {
          setState({ slug, status: 'not-found', tenant: DEFAULT_TENANT });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [slug, isValid]);

  useEffect(() => {
    applyTenantTheme(state.tenant.theme);
    if (typeof document !== 'undefined') {
      document.title =
        state.status === 'not-found'
          ? `找不到門市 (${state.slug}) - QMS Display`
          : state.tenant.pageTitle;
    }
  }, [state.tenant, state.status, state.slug]);

  return state;
}

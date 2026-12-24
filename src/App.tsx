import React, { useState, useEffect, useCallback, useRef } from 'react';
import { BellRing, CloudSun } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useBarcodeScanner } from './hooks/useBarcodeScanner';
import { useWebViewKioskFocus } from './hooks/useWebViewKioskFocus';
import { useQueue } from './hooks/useQueue';
import { useDemoSimulation } from './hooks/useDemoSimulation';
import { useTenant, isKeypadRoute, type TenantLoadStatus } from './hooks/useTenant';
import { useRemoteQueue, parseRoomCodeFromSearch, type RemoteQueueCommand } from './hooks/useRemoteQueue';
import { useChimeSound } from './hooks/useChimeSound';
import { OrderTypeBadge, ClockWidget } from './components/Widgets';
import { KeypadPage } from './components/KeypadPage';
import type { ResolvedTenantConfig } from './types/tenant';

export default function App() {
  const { slug, status, tenant } = useTenant();
  const [pathname, setPathname] = useState(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );

  useEffect(() => {
    const handlePopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const setAppVh = () => {
      const safeVh = window.innerHeight * 0.01;
      document.documentElement.style.setProperty('--app-vh', `${safeVh}px`);
    };
    setAppVh();
    window.addEventListener('resize', setAppVh);
    window.addEventListener('orientationchange', setAppVh);
    return () => {
      window.removeEventListener('resize', setAppVh);
      window.removeEventListener('orientationchange', setAppVh);
    };
  }, []);

  const isKeypad = isKeypadRoute(pathname);

  if (status === 'loading') {
    return (
      <div
        className="w-screen flex items-center justify-center font-sans overflow-hidden box-border"
        style={{
          height: 'calc(var(--app-vh, 1vh) * 100)',
          backgroundColor: 'var(--theme-bg)',
          color: 'var(--theme-text-secondary)',
        }}
      >
        <div className="text-[18px] font-[600] tracking-wider">載入門市設定中…</div>
      </div>
    );
  }

  if (status === 'not-found') {
    return (
      <div
        className="w-screen flex items-center justify-center p-6 font-sans overflow-hidden box-border"
        style={{
          height: 'calc(var(--app-vh, 1vh) * 100)',
          backgroundColor: 'var(--theme-bg)',
          color: 'var(--theme-text)',
        }}
      >
        <div
          className="max-w-md w-full rounded-[24px] p-8 shadow-[0_8px_30px_rgba(0,0,0,0.06)] border text-center"
          style={{
            backgroundColor: 'var(--theme-surface)',
            borderColor: 'var(--theme-border)',
          }}
        >
          <div
            className="w-14 h-14 mx-auto mb-4 rounded-[14px] flex items-center justify-center font-[900] text-[24px]"
            style={{
              backgroundColor: 'var(--theme-logo-bg)',
              color: 'var(--theme-logo-text)',
            }}
          >
            ?
          </div>
          <h1 className="text-[22px] font-[800] mb-2">找不到此門市設定</h1>
          <p className="text-[14px] mb-6" style={{ color: 'var(--theme-text-secondary)' }}>
            尚未建立 <code className="font-mono font-[700]">/{slug}</code> 的設定檔
            （<code className="font-mono">public/tenants/{slug}/config.json</code>）。
          </p>
          <a
            href="/"
            className="inline-block px-5 py-2.5 rounded-[12px] font-[700] text-[14px] text-white no-underline"
            style={{ backgroundColor: 'var(--theme-accent)' }}
          >
            前往預設展示頁
          </a>
        </div>
      </div>
    );
  }

  if (isKeypad) {
    return <KeypadPage slug={slug} tenant={tenant} />;
  }

  return <DisplayView slug={slug} status={status} tenant={tenant} />;
}

interface DisplayViewProps {
  slug: string;
  status: TenantLoadStatus;
  tenant: ResolvedTenantConfig;
}

function DisplayView({ slug, status, tenant }: DisplayViewProps) {
  const [isDemoMode, setIsDemoMode] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('demo') !== '0' && params.get('demo') !== 'false';
  });
  const isDemoModeRef = useRef(isDemoMode);
  isDemoModeRef.current = isDemoMode;

  const [roomCode] = useState(() =>
    typeof window !== 'undefined' ? parseRoomCodeFromSearch(window.location.search) : 'main'
  );

  const [demoToast, setDemoToast] = useState<{ enabled: boolean; seq: number } | null>(null);
  const demoToastTimerRef = useRef<number | null>(null);
  const demoToastSeqRef = useRef(0);

  const [currentSlide, setCurrentSlide] = useState(0);
  const [logoError, setLogoError] = useState(false);
  const { queue, processScan, clearQueue } = useQueue();
  const { playChime } = useChimeSound();
  const lastChimedIdRef = useRef<string | null>(null);

  useEffect(() => {
    const currentId = queue.current?.id ?? null;
    if (!currentId) {
      lastChimedIdRef.current = null;
      return;
    }
    if (currentId !== lastChimedIdRef.current) {
      lastChimedIdRef.current = currentId;
      if (!isDemoModeRef.current) {
        playChime();
      }
    }
  }, [queue.current?.id, playChime]);

  const handleScan = useCallback((scannedData: string) => {
    processScan(scannedData);
  }, [processScan]);

  const setDemoModeWithToast = useCallback((next: boolean) => {
    isDemoModeRef.current = next;
    setIsDemoMode(next);

    demoToastSeqRef.current += 1;
    setDemoToast({ enabled: next, seq: demoToastSeqRef.current });

    if (demoToastTimerRef.current !== null) {
      window.clearTimeout(demoToastTimerRef.current);
    }
    demoToastTimerRef.current = window.setTimeout(() => {
      setDemoToast(null);
      demoToastTimerRef.current = null;
    }, 2500);
  }, []);

  const handleToggleDemoMode = useCallback(() => {
    setDemoModeWithToast(!isDemoModeRef.current);
  }, [setDemoModeWithToast]);

  const handleRemoteCommand = useCallback(
    (cmd: RemoteQueueCommand) => {
      if (cmd.type === 'scan') {
        if (isDemoModeRef.current) {
          setDemoModeWithToast(false);
        }
        processScan(cmd.data);
      } else if (cmd.type === 'clear') {
        clearQueue();
      } else if (cmd.type === 'demo') {
        setDemoModeWithToast(cmd.enabled);
      }
    },
    [processScan, clearQueue, setDemoModeWithToast]
  );

  useRemoteQueue({
    tenantSlug: slug,
    roomCode,
    listen: status === 'ready',
    onCommand: handleRemoteCommand,
  });

  useEffect(() => {
    return () => {
      if (demoToastTimerRef.current !== null) {
        window.clearTimeout(demoToastTimerRef.current);
      }
    };
  }, []);

  const { trapRef } = useWebViewKioskFocus();

  useBarcodeScanner({
    onScan: handleScan,
    onSingleDigit: handleToggleDemoMode,
  });
  useDemoSimulation(status === 'ready' && isDemoMode, handleScan);

  // Reset slide index and logo error state when switching tenants
  useEffect(() => {
    setCurrentSlide(0);
    setLogoError(false);
  }, [tenant.id, tenant.logo]);

  // History Pagination Logic
  const ITEMS_PER_PAGE = 15;
  const [currentPage, setCurrentPage] = useState(0);
  const totalPages = Math.ceil(queue.history.length / ITEMS_PER_PAGE);

  useEffect(() => {
    if (totalPages <= 1) {
      if (currentPage !== 0) setCurrentPage(0);
      return;
    }
    const interval = setInterval(() => {
      setCurrentPage((prev) => (prev + 1) % totalPages);
    }, 3000);
    return () => clearInterval(interval);
  }, [totalPages, currentPage]);

  const displayedHistory = queue.history.slice(
    currentPage * ITEMS_PER_PAGE,
    (currentPage + 1) * ITEMS_PER_PAGE
  );

  const slides = tenant.slides;
  const activeSlide = slides[currentSlide] || slides[0];

  useEffect(() => {
    if (status !== 'ready' || slides.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % slides.length);
    }, tenant.slideIntervalMs);
    return () => clearInterval(timer);
  }, [status, slides.length, tenant.slideIntervalMs]);

  // Preload active tenant images (also primes offline Service Worker runtime cache for this tenant only)
  useEffect(() => {
    if (status !== 'ready') return;
    slides.forEach((slide) => {
      const img = new Image();
      img.src = slide.src;
    });
    if (tenant.logo) {
      const logoImg = new Image();
      logoImg.src = tenant.logo;
    }
  }, [status, slides, tenant.logo]);

  return (
    <div
      className="w-screen flex flex-col p-[clamp(12px,1.2vw,24px)] gap-[clamp(12px,1.2vw,24px)] font-sans overflow-hidden box-border"
      style={{
        height: 'calc(var(--app-vh, 1vh) * 100)',
        backgroundColor: 'var(--theme-bg)',
        color: 'var(--theme-text)',
      }}
      tabIndex={0}
    >
      <input
        ref={trapRef}
        type="text"
        readOnly
        tabIndex={0}
        aria-hidden
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        inputMode="none"
        className="sr-only"
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            (e.target as HTMLInputElement).value = '';
          }
        }}
      />

      {/* Upper Section: Main Visual and Queue Panel */}
      <div className="flex-1 flex flex-row gap-6 min-h-0">

        {/* Left Side: Brand Image Carousel */}
        <div
          className="w-[65%] h-full relative rounded-[32px] overflow-hidden shadow-[0_10px_30px_rgba(0,0,0,0.05)] border-[8px] min-w-0"
          style={{
            borderColor: 'var(--theme-carousel-border)',
            backgroundColor: tenant.slideFit === 'contain' ? 'var(--theme-surface-muted)' : '#000000',
          }}
        >
          {activeSlide && (
            <AnimatePresence initial={false} mode="sync">
              <motion.img
                key={activeSlide.src}
                src={activeSlide.src}
                alt={activeSlide.alt || tenant.brandName}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.8, ease: 'easeInOut' }}
                className={`absolute inset-0 w-full h-full ${
                  tenant.slideFit === 'contain' ? 'object-contain' : 'object-cover'
                }`}
              />
            </AnimatePresence>
          )}

          {activeSlide?.title && (
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/10 to-transparent pointer-events-none" />
          )}

          {(activeSlide?.title || slides.length > 1) && (
            <div className="absolute bottom-0 left-0 right-0 p-[clamp(12px,1.2vw,24px)] flex items-end justify-between gap-4">
              <h2 className="text-[clamp(18px,1.8vw,30px)] font-[800] text-white tracking-[-0.02em] drop-shadow-md truncate">
                {activeSlide?.title || ''}
              </h2>
              {slides.length > 1 && (
                <div className="flex items-center gap-2 shrink-0">
                  {slides.map((slide, index) => (
                    <button
                      type="button"
                      key={`${slide.src}-${index}`}
                      aria-label={`Go to slide ${index + 1}`}
                      onClick={() => setCurrentSlide(index)}
                      className={`h-2 rounded-full transition-all duration-300 ${
                        index === currentSlide ? 'w-8 bg-white' : 'w-2 bg-white/50'
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Side: Vertical Panel for Queue Status */}
        <div className="w-[35%] h-full flex flex-col gap-[clamp(12px,1vw,20px)] min-w-0">

          {/* Top Section: Pickup Now */}
          <div
            className="h-[40%] rounded-[28px] p-[clamp(12px,1.5vw,32px)] shadow-[0_4px_20px_rgba(0,0,0,0.03)] flex flex-col relative overflow-hidden shrink-0 min-h-0"
            style={{ backgroundColor: 'var(--theme-surface)' }}
          >
            <div className="flex items-center gap-2 mb-2">
              <div
                className="p-[10px] rounded-full shrink-0"
                style={{ backgroundColor: 'rgba(var(--theme-accent-rgb), 0.12)' }}
              >
                <BellRing size={24} style={{ color: 'var(--theme-accent)' }} strokeWidth={3} />
              </div>
              <h2
                className="text-[clamp(18px,1.5vw,24px)] font-[700] m-0 flex items-baseline min-w-0 truncate"
                style={{ color: 'var(--theme-text)' }}
              >
                {tenant.labels.pickupTitle}
                {tenant.labels.pickupSubtitle && (
                  <span className="text-[clamp(12px,1vw,16px)] opacity-50 font-[500] ml-2 tracking-wide">
                    {tenant.labels.pickupSubtitle}
                  </span>
                )}
              </h2>
            </div>

            <div className="flex-1 overflow-hidden flex flex-col justify-center items-center relative">
              <AnimatePresence>
                {queue.current && (
                  <motion.div
                    key={queue.current.id}
                    initial={{ opacity: 0, scale: 0.5, y: -40 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 1, transition: { duration: 0 } }}
                    transition={{ type: 'spring', bounce: 0.75, duration: 1.2 }}
                    className="absolute flex items-center justify-center gap-6 max-w-full min-w-0 px-2"
                    style={{ color: 'var(--theme-accent)' }}
                  >
                    <OrderTypeBadge type={queue.current.orderType} size="large" />
                    <span className="text-[clamp(64px,6vw,120px)] font-[800] tracking-[-0.03em] leading-none max-w-[18rem] truncate">
                      {queue.current.num}
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Bottom Section: Completed History (No Header) */}
          <div
            className="flex-1 rounded-[28px] px-[clamp(12px,1.5vw,32px)] py-[clamp(10px,1vw,16px)] flex flex-col min-h-0 overflow-hidden shrink-0"
            style={{ backgroundColor: 'var(--theme-surface-muted)' }}
          >
            {totalPages > 1 && (
              <div className="flex justify-center gap-2 pb-2">
                {Array.from({ length: totalPages }).map((_, i) => (
                  <div
                    key={i}
                    className="w-2 h-2 rounded-full transition-colors duration-300"
                    style={{
                      backgroundColor:
                        i === currentPage
                          ? 'var(--theme-text)'
                          : 'rgba(var(--theme-text-rgb), 0.2)',
                    }}
                  />
                ))}
              </div>
            )}
            <div className="flex-1 overflow-hidden flex flex-col justify-center min-h-0">
              <div className="grid grid-cols-3 grid-rows-5 grid-flow-col gap-y-[clamp(8px,0.7vw,12px)] gap-x-[clamp(8px,0.7vw,12px)] content-start text-left pl-2 h-full min-h-0">
                {displayedHistory.map((item) => (
                  <motion.div
                    layout
                    key={item.id}
                    initial={{ opacity: 0, x: -20, scale: 0.8 }}
                    animate={{ opacity: item.uiState === 'inactive' ? 0.2 : 0.8, x: 0, scale: 1 }}
                    transition={{
                      default: { type: 'spring', bounce: 0.2, duration: 1.0 },
                    }}
                    className="flex items-center min-w-0"
                  >
                    <div
                      className={`flex items-center gap-3 ${
                        item.isNew ? 'animate-number-fade' : ''
                      } ${item.uiState === 'inactive' ? 'opacity-30' : ''}`}
                      style={{
                        color: item.isNew ? 'var(--theme-accent)' : 'var(--theme-text)',
                      }}
                    >
                      <OrderTypeBadge type={item.orderType} size="small" />
                      <span className="text-[clamp(24px,2vw,36px)] font-[800] tracking-[-0.02em] tabular-nums whitespace-nowrap overflow-hidden text-ellipsis min-w-0">
                        {item.num}
                      </span>
                    </div>
                  </motion.div>
                ))}
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* Bottom Bar: Information Strip */}
      <div
        className="h-[clamp(68px,7vh,84px)] rounded-[20px] shadow-[0_4px_20px_rgba(0,0,0,0.03)] border flex flex-row items-center px-[clamp(12px,1.5vw,32px)] relative shrink-0 min-w-0"
        style={{
          backgroundColor: 'var(--theme-surface)',
          borderColor: 'var(--theme-border)',
        }}
      >

        {/* Brand Logo & Name */}
        <div
          className="flex items-center gap-[clamp(10px,1vw,16px)] shrink-0 z-10 min-w-0 max-w-[55%]"
          style={{ backgroundColor: 'var(--theme-surface)' }}
        >
          {tenant.logo && !logoError ? (
            <img
              src={tenant.logo}
              alt={tenant.brandName}
              onError={() => setLogoError(true)}
              className={`w-auto object-contain rounded-[6px] shrink-0 ${
                tenant.showBrandName
                  ? 'h-[clamp(34px,4.4vh,46px)] max-w-[140px]'
                  : 'h-[clamp(38px,5vh,52px)] max-w-[200px]'
              }`}
            />
          ) : (
            <div
              className="w-[clamp(34px,4vh,42px)] h-[clamp(34px,4vh,42px)] rounded-[10px] flex items-center justify-center font-[900] text-[clamp(16px,1.5vw,20px)] shrink-0"
              style={{
                backgroundColor: 'var(--theme-logo-bg)',
                color: 'var(--theme-logo-text)',
              }}
            >
              {tenant.logoFallbackText}
            </div>
          )}

          {(() => {
            const shouldShowName = tenant.showBrandName || !tenant.logo || logoError;
            if (!shouldShowName && !tenant.brandSubtitle) return null;
            return (
              <div
                className={`flex flex-col justify-center min-w-0 ${
                  !shouldShowName ? 'pl-[clamp(10px,1vw,16px)] border-l' : ''
                }`}
                style={!shouldShowName ? { borderColor: 'var(--theme-border)' } : undefined}
              >
                {shouldShowName && (
                  <span
                    className="text-[clamp(18px,1.6vw,26px)] font-[800] tracking-[-0.02em] leading-tight truncate"
                    style={{ color: 'var(--theme-text)' }}
                  >
                    {tenant.brandName}
                  </span>
                )}
                {tenant.brandSubtitle && (
                  <span
                    className={`${
                      shouldShowName
                        ? 'text-[clamp(10px,0.8vw,13px)] mt-[2px]'
                        : 'text-[clamp(13px,1.1vw,17px)]'
                    } font-[600] tracking-wider leading-tight truncate`}
                    style={{ color: 'var(--theme-text-secondary)' }}
                  >
                    {tenant.brandSubtitle}
                  </span>
                )}
              </div>
            );
          })()}
        </div>

        {/* Empty space filling the center */}
        <div className="flex-1 min-w-[12px]" />

        {/* Local Weather & Temperature */}
        <div
          className="flex items-center gap-[12px] pr-[clamp(10px,1.2vw,24px)] border-r min-w-0 shrink-0"
          style={{ borderColor: 'var(--theme-border)' }}
        >
          <div
            className="p-[10px] rounded-[12px]"
            style={{ backgroundColor: 'rgba(var(--theme-weather-accent-rgb), 0.12)' }}
          >
            <CloudSun size={24} style={{ color: 'var(--theme-weather-accent)' }} strokeWidth={2.5} />
          </div>
          <div className="flex flex-col justify-center min-w-[60px]">
            <div
              className="text-[clamp(16px,1.5vw,22px)] font-[700] leading-none mb-[4px]"
              style={{ color: 'var(--theme-text)' }}
            >
              {tenant.labels.weatherTemp}
            </div>
            <div
              className="text-[clamp(10px,0.8vw,12px)] font-[600] tracking-wider leading-none truncate"
              style={{ color: 'var(--theme-text-secondary)' }}
            >
              {tenant.labels.weatherLocation}
            </div>
          </div>
        </div>

        {/* Clock & Date */}
        <ClockWidget />

        {/* Transient Demo Mode Toggle Feedback */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
          <AnimatePresence>
            {demoToast && (
              <motion.div
                key={demoToast.seq}
                initial={{ opacity: 0, y: 6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.96 }}
                transition={{ duration: 0.2 }}
                className="flex items-center gap-2.5 px-5 py-2 rounded-full bg-[#1A1A1A] text-white shadow-md"
              >
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    demoToast.enabled ? 'bg-[#22C55E]' : 'bg-[#9CA3AF]'
                  }`}
                />
                <span className="text-[clamp(14px,1.1vw,18px)] font-[700] tracking-wide whitespace-nowrap">
                  Demo Mode: {demoToast.enabled ? 'ON' : 'OFF'}
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

      </div>

    </div>
  );
}

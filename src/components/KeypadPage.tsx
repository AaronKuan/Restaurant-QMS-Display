import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  BellRing,
  Check,
  Copy,
  Delete,
  ExternalLink,
  RotateCcw,
  Settings,
  ShoppingBag,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import type { ResolvedTenantConfig } from '../types/tenant';
import { useRemoteQueue, parseRoomCodeFromSearch } from '../hooks/useRemoteQueue';
import { UberEatsIcon, FoodpandaIcon } from './Widgets';

interface KeypadPageProps {
  slug: string;
  tenant: ResolvedTenantConfig;
}

interface RecentCall {
  num: string;
  orderType: string;
  action: 'call' | 'pickup';
}

const ORDER_TYPES: { value: string; label: string; color?: string }[] = [
  { value: '', label: '一般' },
  { value: '1', label: '內用' },
  { value: '2', label: '外帶' },
  { value: '4', label: 'Uber', color: '#06C167' },
  { value: '5', label: 'panda', color: '#D70F64' },
];

function triggerHaptic(durationMs = 15) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(durationMs);
    }
  } catch {
    // ignore
  }
}

function formatOrderNumber(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 6);
  if (!cleaned) return '';
  if (/^\d+$/.test(cleaned) && cleaned.length < 3) {
    return cleaned.padStart(3, '0');
  }
  return cleaned;
}

function computeNextNumber(lastNum: string): string {
  const parsed = parseInt(lastNum, 10);
  if (isNaN(parsed) || parsed < 0) return '001';
  const next = parsed >= 999 ? 1 : parsed + 1;
  return String(next).padStart(3, '0');
}

export function KeypadPage({ slug, tenant }: KeypadPageProps) {
  const [roomCode, setRoomCode] = useState<string>(() =>
    typeof window !== 'undefined' ? parseRoomCodeFromSearch(window.location.search) : 'main'
  );
  const [roomDraft, setRoomDraft] = useState(roomCode);
  const [showSettings, setShowSettings] = useState(false);

  const [inputNum, setInputNum] = useState('');
  const [orderType, setOrderType] = useState('2');
  const [lastCalledNum, setLastCalledNum] = useState('000');
  const [recentCalls, setRecentCalls] = useState<RecentCall[]>([]);
  const [sending, setSending] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  const { sendCommand } = useRemoteQueue({
    tenantSlug: slug,
    roomCode,
    listen: false,
  });

  const showFeedback = useCallback(
    (kind: 'success' | 'error' | 'info', text: string, durationMs = 2600) => {
      setFeedback({ kind, text });
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
      feedbackTimerRef.current = window.setTimeout(() => {
        setFeedback(null);
        feedbackTimerRef.current = null;
      }, durationMs);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setLogoError(false);
  }, [tenant.logo]);

  // Build display URL for easy opening / copying
  const displayPath = slug === 'default' ? '/' : `/${slug}`;
  const displayQuery = new URLSearchParams();
  displayQuery.set('demo', '0');
  if (roomCode && roomCode !== 'main') {
    displayQuery.set('room', roomCode);
  }
  const displayHref = `${displayPath}?${displayQuery.toString()}`;
  const fullDisplayUrl =
    typeof window !== 'undefined' ? `${window.location.origin}${displayHref}` : displayHref;

  const handleDigit = useCallback((digit: string) => {
    triggerHaptic(12);
    setInputNum((prev) => {
      if (prev.length >= 6) return prev;
      return prev + digit;
    });
  }, []);

  const handleBackspace = useCallback(() => {
    triggerHaptic(12);
    setInputNum((prev) => prev.slice(0, -1));
  }, []);

  const handleClearInput = useCallback(() => {
    triggerHaptic(12);
    setInputNum('');
  }, []);

  const handleNextNumber = useCallback(() => {
    triggerHaptic(15);
    const base = inputNum || lastCalledNum;
    setInputNum(computeNextNumber(base));
  }, [inputNum, lastCalledNum]);

  const sendQueueAction = useCallback(
    async (action: 'call' | 'pickup', overrideNum?: string) => {
      const targetRaw = overrideNum !== undefined ? overrideNum : inputNum;
      const formatted = formatOrderNumber(targetRaw);
      if (!formatted) {
        showFeedback('info', '請先輸入號碼');
        return;
      }

      if (sending) return;
      setSending(true);
      triggerHaptic(action === 'call' ? 25 : 15);

      const statusCode = action === 'call' ? '1' : '0';
      const payloadData = `${formatted},${orderType},${statusCode}`;
      const result = await sendCommand({ type: 'scan', data: payloadData });

      setSending(false);

      if (!result.ok) {
        showFeedback('error', result.error || '傳送失敗，請重試', 4000);
        return;
      }

      setLastCalledNum(formatted);
      setInputNum('');
      setRecentCalls((prev) => {
        const filtered = prev.filter((item) => item.num !== formatted);
        return [{ num: formatted, orderType, action }, ...filtered].slice(0, 6);
      });

      const typeLabel =
        ORDER_TYPES.find((t) => t.value === orderType)?.label || '';
      const suffix = typeLabel && orderType !== '' ? `（${typeLabel}）` : '';
      showFeedback(
        'success',
        action === 'call'
          ? `已送出叫號：${formatted}${suffix}`
          : `已標記取餐：${formatted}`
      );
    },
    [inputNum, orderType, sending, sendCommand, showFeedback]
  );

  const handleRemoteDemoToggle = useCallback(
    async (enabled: boolean) => {
      if (sending) return;
      setSending(true);
      triggerHaptic(15);
      const result = await sendCommand({ type: 'demo', enabled });
      setSending(false);
      if (result.ok) {
        showFeedback('success', enabled ? '已開啟看板模擬模式' : '已關閉看板模擬模式');
      } else {
        showFeedback('error', result.error || '傳送失敗');
      }
    },
    [sending, sendCommand, showFeedback]
  );

  const handleRemoteClear = useCallback(async () => {
    if (sending) return;
    setSending(true);
    triggerHaptic(20);
    const result = await sendCommand({ type: 'clear' });
    setSending(false);
    if (result.ok) {
      showFeedback('success', '已清空看板號碼');
    } else {
      showFeedback('error', result.error || '傳送失敗');
    }
  }, [sending, sendCommand, showFeedback]);

  const handleSaveRoom = useCallback(() => {
    const cleaned = (roomDraft || '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 32);
    const nextRoom = cleaned || 'main';
    setRoomCode(nextRoom);
    setRoomDraft(nextRoom);
    setShowSettings(false);
    showFeedback('info', `已切換頻道：${nextRoom}`);

    try {
      const url = new URL(window.location.href);
      if (nextRoom === 'main') {
        url.searchParams.delete('room');
      } else {
        url.searchParams.set('room', nextRoom);
      }
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
  }, [roomDraft, showFeedback]);

  const handleCopyDisplayUrl = useCallback(async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(fullDisplayUrl);
        setCopiedUrl(true);
        window.setTimeout(() => setCopiedUrl(false), 1800);
        return;
      }
    } catch {
      // fallback below
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = fullDisplayUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      showFeedback('error', '無法自動複製，請手動複製網址');
    }
  }, [fullDisplayUrl, showFeedback]);

  // Allow hardware keyboard testing when opened on desktop
  useEffect(() => {
    if (showSettings) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClearInput();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        void sendQueueAction('call');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showSettings, handleDigit, handleBackspace, handleClearInput, sendQueueAction]);

  const previewNumber = formatOrderNumber(inputNum);
  const activeTypeObj = ORDER_TYPES.find((t) => t.value === orderType);

  return (
    <div
      className="w-full max-w-[480px] mx-auto flex flex-col font-sans select-none overflow-hidden box-border px-3 pt-2.5 pb-3"
      style={{
        height: 'calc(var(--app-vh, 1vh) * 100)',
        paddingBottom: 'max(12px, env(safe-area-inset-bottom))',
        backgroundColor: 'var(--theme-bg)',
        color: 'var(--theme-text)',
        touchAction: 'manipulation',
      }}
    >
      {/* Header */}
      <header className="flex items-center justify-between gap-2 pb-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {tenant.logo && !logoError ? (
            <img
              src={tenant.logo}
              alt={tenant.brandName}
              onError={() => setLogoError(true)}
              className="h-8 w-auto max-w-[110px] object-contain shrink-0"
            />
          ) : (
            <div
              className="w-8 h-8 rounded-[8px] flex items-center justify-center font-[900] text-[13px] shrink-0"
              style={{
                backgroundColor: 'var(--theme-logo-bg)',
                color: 'var(--theme-logo-text)',
              }}
            >
              {tenant.logoFallbackText}
            </div>
          )}
          <div className="flex flex-col min-w-0">
            <span className="text-[14px] font-[800] leading-tight truncate">
              模擬叫號機鍵盤
            </span>
            <span
              className="text-[11px] font-[600] leading-tight truncate"
              style={{ color: 'var(--theme-text-secondary)' }}
            >
              頻道：{roomCode}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setRoomDraft(roomCode);
            setShowSettings(true);
          }}
          aria-label="開啟設定"
          className="flex items-center gap-1.5 px-3 py-2 rounded-[12px] border text-[12px] font-[700] shrink-0 active:scale-95 transition-transform"
          style={{
            backgroundColor: 'var(--theme-surface)',
            borderColor: 'var(--theme-border)',
            color: 'var(--theme-text)',
          }}
        >
          <Settings size={15} />
          <span>設定</span>
        </button>
      </header>

      {/* Number Display Card */}
      <section
        className="rounded-[20px] border px-4 py-3 shadow-[0_4px_16px_rgba(0,0,0,0.04)] flex flex-col justify-between shrink-0 mb-2.5"
        style={{
          backgroundColor: 'var(--theme-surface)',
          borderColor: 'var(--theme-border)',
        }}
      >
        <div className="flex items-center justify-between gap-2 mb-1">
          <div className="flex items-center gap-1.5">
            {orderType === '1' && <Utensils size={14} style={{ color: 'var(--theme-accent)' }} />}
            {orderType === '2' && <ShoppingBag size={14} style={{ color: 'var(--theme-accent)' }} />}
            {orderType === '4' && (
              <span className="w-4 h-4 rounded-[4px] bg-[#06C167] text-white flex items-center justify-center">
                <UberEatsIcon size={11} />
              </span>
            )}
            {orderType === '5' && (
              <span className="w-4 h-4 rounded-[4px] bg-[#D70F64] text-white flex items-center justify-center">
                <FoodpandaIcon size={11} />
              </span>
            )}
            <span
              className="text-[12px] font-[700]"
              style={{ color: 'var(--theme-text-secondary)' }}
            >
              {activeTypeObj?.label || '一般'}單號
            </span>
          </div>

          <span
            className="text-[11px] font-[600] tabular-nums"
            style={{ color: 'var(--theme-text-secondary)' }}
          >
            上一號：{lastCalledNum}
          </span>
        </div>

        <div className="flex items-baseline justify-center min-h-[60px]">
          <span
            className="text-[52px] font-[900] tracking-[0.06em] leading-none tabular-nums"
            style={{
              color: inputNum ? 'var(--theme-accent)' : 'rgba(var(--theme-text-rgb), 0.18)',
            }}
          >
            {inputNum || '---'}
          </span>
        </div>

        <div className="h-5 flex items-center justify-center mt-1">
          {feedback ? (
            <span
              className="text-[12px] font-[700] truncate"
              style={{
                color:
                  feedback.kind === 'error'
                    ? '#DC2626'
                    : feedback.kind === 'success'
                      ? '#15803D'
                      : 'var(--theme-text-secondary)',
              }}
            >
              {feedback.text}
            </span>
          ) : (
            <span
              className="text-[11px] font-[600] truncate"
              style={{ color: 'var(--theme-text-secondary)' }}
            >
              {previewNumber ? `送出時將顯示為 ${previewNumber}` : '請輸入取餐號碼，或按「+1」自動下一號'}
            </span>
          )}
        </div>
      </section>

      {/* Order Type Selector */}
      <div className="grid grid-cols-5 gap-1.5 shrink-0 mb-2">
        {ORDER_TYPES.map((type) => {
          const isActive = orderType === type.value;
          return (
            <button
              key={type.value || 'none'}
              type="button"
              onClick={() => {
                triggerHaptic(10);
                setOrderType(type.value);
              }}
              className="py-2 px-1 rounded-[12px] border text-[12px] font-[700] flex items-center justify-center gap-1 transition-all active:scale-95"
              style={{
                backgroundColor: isActive
                  ? type.color || 'var(--theme-accent)'
                  : 'var(--theme-surface)',
                borderColor: isActive
                  ? type.color || 'var(--theme-accent)'
                  : 'var(--theme-border)',
                color: isActive ? '#FFFFFF' : 'var(--theme-text)',
              }}
            >
              {type.value === '1' && <Utensils size={12} />}
              {type.value === '2' && <ShoppingBag size={12} />}
              <span className="truncate">{type.label}</span>
            </button>
          );
        })}
      </div>

      {/* Recent Called Chips */}
      {recentCalls.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 mb-1.5 shrink-0">
          <span
            className="text-[11px] font-[700] shrink-0"
            style={{ color: 'var(--theme-text-secondary)' }}
          >
            最近：
          </span>
          {recentCalls.map((item) => (
            <button
              key={`${item.num}-${item.action}`}
              type="button"
              onClick={() => {
                triggerHaptic(10);
                setInputNum(item.num);
                setOrderType(item.orderType);
              }}
              className="px-2.5 py-1 rounded-full border text-[12px] font-[700] tabular-nums shrink-0 active:scale-95"
              style={{
                backgroundColor: 'var(--theme-surface)',
                borderColor: 'var(--theme-border)',
                color:
                  item.action === 'pickup' ? 'var(--theme-text-secondary)' : 'var(--theme-text)',
                textDecoration: item.action === 'pickup' ? 'line-through' : 'none',
              }}
            >
              {item.num}
            </button>
          ))}
        </div>
      )}

      {/* Numeric Keypad Grid */}
      <div className="flex-1 min-h-0 grid grid-cols-3 grid-rows-4 gap-2 mb-2.5">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
          <button
            key={digit}
            type="button"
            onClick={() => handleDigit(digit)}
            className="rounded-[18px] border shadow-[0_2px_6px_rgba(0,0,0,0.03)] text-[28px] font-[800] tabular-nums flex items-center justify-center active:scale-95 transition-transform"
            style={{
              backgroundColor: 'var(--theme-surface)',
              borderColor: 'var(--theme-border)',
              color: 'var(--theme-text)',
              WebkitTapHighlightColor: 'transparent',
            }}
          >
            {digit}
          </button>
        ))}

        <button
          type="button"
          onClick={handleClearInput}
          className="rounded-[18px] border shadow-[0_2px_6px_rgba(0,0,0,0.03)] text-[18px] font-[800] flex items-center justify-center gap-1 active:scale-95 transition-transform"
          style={{
            backgroundColor: 'var(--theme-surface-muted)',
            borderColor: 'var(--theme-border)',
            color: 'var(--theme-text)',
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          <RotateCcw size={18} />
          <span>清除</span>
        </button>

        <button
          type="button"
          onClick={() => handleDigit('0')}
          className="rounded-[18px] border shadow-[0_2px_6px_rgba(0,0,0,0.03)] text-[28px] font-[800] tabular-nums flex items-center justify-center active:scale-95 transition-transform"
          style={{
            backgroundColor: 'var(--theme-surface)',
            borderColor: 'var(--theme-border)',
            color: 'var(--theme-text)',
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          0
        </button>

        <button
          type="button"
          onClick={handleBackspace}
          aria-label="退格"
          className="rounded-[18px] border shadow-[0_2px_6px_rgba(0,0,0,0.03)] flex items-center justify-center active:scale-95 transition-transform"
          style={{
            backgroundColor: 'var(--theme-surface-muted)',
            borderColor: 'var(--theme-border)',
            color: 'var(--theme-text)',
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          <Delete size={24} />
        </button>
      </div>

      {/* Primary Action Row */}
      <div className="grid grid-cols-12 gap-2 shrink-0 h-[58px]">
        <button
          type="button"
          onClick={handleNextNumber}
          className="col-span-3 rounded-[16px] border text-[16px] font-[800] flex items-center justify-center active:scale-95 transition-transform"
          style={{
            backgroundColor: 'var(--theme-surface)',
            borderColor: 'var(--theme-border)',
            color: 'var(--theme-accent)',
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          +1
        </button>

        <button
          type="button"
          disabled={sending || !inputNum}
          onClick={() => void sendQueueAction('pickup')}
          className="col-span-4 rounded-[16px] border text-[15px] font-[800] flex items-center justify-center gap-1 active:scale-95 transition-transform disabled:opacity-45"
          style={{
            backgroundColor: 'var(--theme-surface)',
            borderColor: 'var(--theme-accent)',
            color: 'var(--theme-accent)',
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          <Check size={17} strokeWidth={2.8} />
          <span>已取餐</span>
        </button>

        <button
          type="button"
          disabled={sending || !inputNum}
          onClick={() => void sendQueueAction('call')}
          className="col-span-5 rounded-[16px] shadow-[0_4px_12px_rgba(0,0,0,0.12)] text-[17px] font-[900] text-white flex items-center justify-center gap-1.5 active:scale-95 transition-transform disabled:opacity-45"
          style={{
            backgroundColor: 'var(--theme-accent)',
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          <BellRing size={19} strokeWidth={2.5} />
          <span>{sending ? '傳送中…' : '叫號'}</span>
        </button>
      </div>

      {/* Settings Drawer / Modal */}
      {showSettings && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-3"
          onClick={() => setShowSettings(false)}
        >
          <div
            className="w-full max-w-[420px] rounded-[24px] p-5 shadow-xl border"
            style={{
              backgroundColor: 'var(--theme-surface)',
              borderColor: 'var(--theme-border)',
              color: 'var(--theme-text)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[18px] font-[800] m-0">連線與看板設定</h2>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                aria-label="關閉設定"
                className="p-1.5 rounded-full"
                style={{ backgroundColor: 'var(--theme-surface-muted)' }}
              >
                <X size={18} />
              </button>
            </div>

            <div className="mb-4">
              <label
                htmlFor="qms-room-input"
                className="block text-[12px] font-[700] mb-1.5"
                style={{ color: 'var(--theme-text-secondary)' }}
              >
                配對頻道代碼（預設 main，需與看板網址 ?room= 一致）
              </label>
              <div className="flex gap-2">
                <input
                  id="qms-room-input"
                  type="text"
                  value={roomDraft}
                  onChange={(e) => setRoomDraft(e.target.value)}
                  placeholder="main"
                  autoCapitalize="none"
                  autoCorrect="off"
                  className="flex-1 px-3 py-2 rounded-[12px] border text-[14px] font-[700] outline-none"
                  style={{
                    borderColor: 'var(--theme-border)',
                    color: 'var(--theme-text)',
                    backgroundColor: 'var(--theme-bg)',
                  }}
                />
                <button
                  type="button"
                  onClick={handleSaveRoom}
                  className="px-4 py-2 rounded-[12px] text-[13px] font-[800] text-white shrink-0"
                  style={{ backgroundColor: 'var(--theme-accent)' }}
                >
                  套用
                </button>
              </div>
            </div>

            <div className="mb-4">
              <div
                className="text-[12px] font-[700] mb-1.5"
                style={{ color: 'var(--theme-text-secondary)' }}
              >
                遠端控制看板
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleRemoteDemoToggle(false)}
                  className="py-2.5 px-2 rounded-[12px] border text-[12px] font-[700] disabled:opacity-45"
                  style={{
                    borderColor: 'var(--theme-border)',
                    backgroundColor: 'var(--theme-bg)',
                  }}
                >
                  關閉 Demo
                </button>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleRemoteDemoToggle(true)}
                  className="py-2.5 px-2 rounded-[12px] border text-[12px] font-[700] disabled:opacity-45"
                  style={{
                    borderColor: 'var(--theme-border)',
                    backgroundColor: 'var(--theme-bg)',
                  }}
                >
                  開啟 Demo
                </button>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void handleRemoteClear()}
                  className="py-2.5 px-2 rounded-[12px] border text-[12px] font-[700] text-[#DC2626] flex items-center justify-center gap-1 disabled:opacity-45"
                  style={{
                    borderColor: '#FECACA',
                    backgroundColor: '#FEF2F2',
                  }}
                >
                  <Trash2 size={13} />
                  <span>清空</span>
                </button>
              </div>
            </div>

            <div className="pt-3 border-t" style={{ borderColor: 'var(--theme-border)' }}>
              <div
                className="text-[12px] font-[700] mb-1.5"
                style={{ color: 'var(--theme-text-secondary)' }}
              >
                目標看板網址（已關閉 Demo）
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyDisplayUrl()}
                  className="flex-1 py-2.5 px-3 rounded-[12px] border text-[13px] font-[700] flex items-center justify-center gap-1.5"
                  style={{
                    borderColor: 'var(--theme-border)',
                    backgroundColor: 'var(--theme-surface-muted)',
                  }}
                >
                  {copiedUrl ? <Check size={15} /> : <Copy size={15} />}
                  <span>{copiedUrl ? '已複製網址' : '複製看板網址'}</span>
                </button>
                <a
                  href={displayHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 px-3 rounded-[12px] text-[13px] font-[700] text-white flex items-center justify-center gap-1 no-underline shrink-0"
                  style={{ backgroundColor: 'var(--theme-accent)' }}
                >
                  <ExternalLink size={15} />
                  <span>開啟看板</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

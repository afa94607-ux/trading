import React, { useEffect, useRef, useState } from 'react';
import {
  createChart,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  ColorType,
  CrosshairMode,
  type IChartApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import { Maximize2, Minimize2, RefreshCw } from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import type { CandleBar, MarketCandlesResponse } from '../types/index.ts';
import { useApp } from '../hooks/useAppContext.tsx';

const INTERVALS = ['1m', '5m', '15m', '30m', '1h', '4h', '1d', '1w'];

function computeMA(candles: CandleBar[], period: number) {
  const result: Array<{ time: UTCTimestamp; value: number }> = [];
  for (let i = period - 1; i < candles.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      sum += candles[j].close;
    }
    result.push({
      time: candles[i].time as UTCTimestamp,
      value: Number((sum / period).toFixed(6)),
    });
  }
  return result;
}

export function CandlestickChart({
  symbol,
  height = 320,
}: {
  symbol: string;
  height?: number;
}) {
  const { theme } = useApp();
  const [interval, setIntervalState] = useState('15m');
  const [data, setData] = useState<MarketCandlesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [showMA, setShowMA] = useState(true);
  const [fullScreen, setFullScreen] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);

  const loadCandles = async (sym: string, iv: string) => {
    setLoading(true);
    try {
      const res = await apiRequest<MarketCandlesResponse>(
        `/api/markets/${encodeURIComponent(sym)}/candles?interval=${iv}`,
        { auth: false }
      );
      setData(res);
    } catch {
      setData({
        symbol: sym,
        interval: iv,
        candles: [],
        source: 'unavailable',
        status: 'unavailable',
        note: 'Unable to load chart history right now.',
        updatedAt: new Date().toISOString(),
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCandles(symbol, interval);
  }, [symbol, interval]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !data || data.candles.length === 0) return;

    const isDark = theme === 'dark';
    const chart = createChart(el, {
      width: el.clientWidth,
      height: fullScreen ? window.innerHeight - 130 : height,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? '#14181F' : '#FFFFFF' },
        textColor: isDark ? '#9CA3AF' : '#4B5563',
        fontFamily: "'JetBrains Mono', monospace",
      },
      grid: {
        vertLines: { color: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' },
        horzLines: { color: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: {
        borderColor: isDark ? '#1E232B' : '#E5E7EB',
      },
      timeScale: {
        borderColor: isDark ? '#1E232B' : '#E5E7EB',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#26B784',
      downColor: '#F53250',
      borderVisible: false,
      wickUpColor: '#26B784',
      wickDownColor: '#F53250',
    });

    candleSeries.setData(
      data.candles.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    const hasVol = data.candles.some((c) => c.volume > 0);
    if (hasVol) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: '',
      });
      volSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.78, bottom: 0 },
      });
      volSeries.setData(
        data.candles.map((c) => ({
          time: c.time as UTCTimestamp,
          value: c.volume,
          color: c.close >= c.open ? 'rgba(38, 183, 132, 0.28)' : 'rgba(245, 50, 80, 0.28)',
        }))
      );
    }

    if (showMA && data.candles.length >= 7) {
      const ma7 = chart.addSeries(LineSeries, {
        color: '#FFD500',
        lineWidth: 1,
        priceLineVisible: false,
      });
      ma7.setData(computeMA(data.candles, 7));

      if (data.candles.length >= 25) {
        const ma25 = chart.addSeries(LineSeries, {
          color: '#6366F1',
          lineWidth: 1,
          priceLineVisible: false,
        });
        ma25.setData(computeMA(data.candles, 25));
      }
    }

    chart.timeScale().fitContent();
    chartRef.current = chart;

    const handleResize = () => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({
          width: containerRef.current.clientWidth,
          height: fullScreen ? window.innerHeight - 130 : height,
        });
      }
    };

    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
      chartRef.current = null;
    };
  }, [data, theme, showMA, fullScreen, height]);

  const wrapperClass = fullScreen
    ? 'fixed inset-0 z-50 bg-white dark:bg-[#14181F] p-4 flex flex-col'
    : 'bg-white dark:bg-[#14181F] rounded-2xl border border-neutral-200/80 dark:border-neutral-800 p-3';

  return (
    <div className={wrapperClass}>
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-neutral-100 dark:border-neutral-800">
        <div className="flex items-center gap-1 overflow-x-auto">
          {INTERVALS.map((iv) => (
            <button
              key={iv}
              type="button"
              onClick={() => setIntervalState(iv)}
              className={`px-2.5 py-1 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                interval === iv
                  ? 'bg-[#FFD500] text-[#080808] font-semibold'
                  : 'text-[#8C929B] hover:text-[#080808] dark:hover:text-white'
              }`}
            >
              {iv}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowMA((s) => !s)}
            className={`px-2 py-1 text-xs rounded-lg border transition-colors whitespace-nowrap ${
              showMA
                ? 'border-[#FFD500] bg-[#FFD500]/15 text-[#080808] dark:text-[#FFD500]'
                : 'border-neutral-200 dark:border-neutral-700 text-[#8C929B]'
            }`}
          >
            MA 7 / 25
          </button>
          <button
            type="button"
            onClick={() => loadCandles(symbol, interval)}
            aria-label="Refresh chart"
            className="p-1.5 rounded-lg text-[#8C929B] hover:text-[#080808] dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setFullScreen((f) => !f)}
            aria-label="Toggle full screen"
            className="p-1.5 rounded-lg text-[#8C929B] hover:text-[#080808] dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            {fullScreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {data?.note && (
        <div className="mt-2 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 rounded-lg px-3 py-1.5">
          {data.note}
        </div>
      )}

      <div className="relative mt-2 flex-1" style={{ minHeight: fullScreen ? undefined : height }}>
        {loading ? (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-[#8C929B]">
            Loading verified market candles...
          </div>
        ) : !data || data.candles.length === 0 ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6">
            <p className="text-sm font-medium text-[#080808] dark:text-white">
              Historical chart feed unavailable
            </p>
            <p className="text-xs text-[#8C929B] mt-1 max-w-sm">
              External market data provider did not return OHLCV bars for {symbol} ({interval}). No fabricated candles are displayed.
            </p>
          </div>
        ) : (
          <div ref={containerRef} className="w-full h-full" />
        )}
      </div>

      {data && data.candles.length > 0 && (
        <div className="mt-2 flex items-center justify-between text-[11px] text-[#8C929B]">
          <span>Source: {data.source}</span>
          <span>MA7 (Yellow) · MA25 (Indigo)</span>
        </div>
      )}
    </div>
  );
}

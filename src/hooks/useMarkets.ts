import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../services/api.ts';
import type { MarketTicker } from '../types/index.ts';
import { useApp } from './useAppContext.tsx';

export function useMarkets() {
  const { isAuthenticated, notify } = useApp();
  const [markets, setMarkets] = useState<MarketTicker[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const fetchMarkets = useCallback(async (force = false) => {
    try {
      const res = await apiRequest<{ markets: MarketTicker[]; serverTime: string }>(
        `/api/markets${force ? '?refresh=1' : ''}`,
        { auth: false }
      );
      setMarkets(res.markets);
      setLastUpdated(res.serverTime);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to load market data.');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchFavorites = useCallback(async () => {
    if (!isAuthenticated) {
      setFavorites([]);
      return;
    }
    try {
      const res = await apiRequest<{ symbols: string[] }>('/api/markets/favorites/list');
      setFavorites(res.symbols);
    } catch {
      // Ignore if session expired
    }
  }, [isAuthenticated]);

  useEffect(() => {
    fetchMarkets(false);
    const interval = setInterval(() => fetchMarkets(false), 12_000);

    // Connect WebSocket for live pushed snapshots
    let ws: WebSocket | null = null;
    try {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws/markets`);
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'markets_snapshot' && Array.isArray(msg.markets)) {
            setMarkets(msg.markets);
            setLastUpdated(msg.timestamp || new Date().toISOString());
            setLoading(false);
          }
        } catch {
          // Ignore malformed message
        }
      };
    } catch {
      // Fallback polling already active
    }

    return () => {
      clearInterval(interval);
      if (ws && ws.readyState <= WebSocket.OPEN) {
        ws.close();
      }
    };
  }, [fetchMarkets]);

  useEffect(() => {
    fetchFavorites();
  }, [fetchFavorites]);

  const toggleFavorite = useCallback(
    async (symbol: string) => {
      if (!isAuthenticated) {
        notify('Please sign in to save favorite instruments.', 'info');
        return;
      }
      try {
        const res = await apiRequest<{ symbol: string; favorited: boolean }>(
          '/api/markets/favorites/toggle',
          { method: 'POST', body: { symbol } }
        );
        setFavorites((prev) =>
          res.favorited ? Array.from(new Set([...prev, symbol])) : prev.filter((s) => s !== symbol)
        );
      } catch (err: any) {
        notify(err?.message || 'Unable to update favorites.', 'error');
      }
    },
    [isAuthenticated, notify]
  );

  return {
    markets,
    favorites,
    loading,
    error,
    lastUpdated,
    refreshMarkets: () => fetchMarkets(true),
    toggleFavorite,
  };
}

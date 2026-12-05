import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { nativeBridge } from '../services/nativeBridge';

const STORAGE_KEY = 'nutritrack-ios-profile-expiration';

function readSavedExpiry(): number | null {
  const value = Number(localStorage.getItem(STORAGE_KEY));
  return Number.isFinite(value) && value > 0 ? value : null;
}

export default function AppExpiryCountdown() {
  const [expiresAt, setExpiresAt] = useState<number | null>(() => readSavedExpiry());
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      void nativeBridge.getProvisioningProfileExpiration().then(result => {
        if (result.expirationDate && Number.isFinite(result.expirationDate)) {
          localStorage.setItem(STORAGE_KEY, String(result.expirationDate));
          setExpiresAt(result.expirationDate);
        }
      }).catch(() => undefined);
    }
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  if (!expiresAt) return <p className="text-[10px] leading-tight text-text-secondary">iOS profile expiry unavailable</p>;
  const remaining = expiresAt - now;
  if (remaining <= 0) return <p className="text-[10px] font-semibold leading-tight text-danger">Rebuild Required – Reinstall the app using Xcode.</p>;
  const seconds = Math.floor(remaining / 1000);
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const warning = remaining < 24 * 60 * 60 * 1000;
  return <p className={`text-[10px] leading-tight ${warning ? 'font-semibold text-warning-yellow' : 'text-text-secondary'}`} aria-live="off">iOS app expires in {days}d {hours}h {minutes}m {secs}s</p>;
}

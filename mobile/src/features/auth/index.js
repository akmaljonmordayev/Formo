import { useCallback, useEffect, useState } from 'react';
import { api, AuthError } from '../../services/api';
import * as storage from '../../utils/storage';
import { isValidChallenge } from './telegram';

/** PATCH /auth/me qabul qiladigan maydonlar (UpdateProfileDto). address yuborilmaydi — server 400 qaytaradi */
const PROFILE_KEYS = ['fullName', 'gender', 'age', 'height', 'weight'];

export function pickProfileFields(fields) {
  const body = {};
  PROFILE_KEYS.forEach((key) => {
    if (fields?.[key] !== undefined) body[key] = fields[key];
  });
  return body;
}

const RESTORE_RETRY_DELAYS_MS = [1000, 2500];
// Oxirgi profil nusxasi: sekin/uzilgan internetda ilova splash'da qotib qolmasdan shu bilan ochiladi
const USER_CACHE_KEY = 'formo_user_cache';
// Server shu vaqt ichida javob bermasa — saqlangan profil bilan ochamiz (javob kelgach yangilanadi)
const RESTORE_FAST_MS = 4000;

async function readCachedUser() {
  try {
    const raw = await storage.getItem(USER_CACHE_KEY);
    const user = raw ? JSON.parse(raw) : null;
    return user && typeof user === 'object' && user.id ? user : null;
  } catch {
    return null;
  }
}

/** Sessiya yaroqsizligi aniq (refresh rad etildi yoki hisob bloklangan) — tarmoq/server xatosi emas */
export function isSessionInvalid(err) {
  return err instanceof AuthError || err?.status === 401 || err?.status === 403;
}

/** GET /auth/me; vaqtinchalik xatoda (tarmoq, 5xx, 429) qisqa pauza bilan qayta uriniladi */
export async function meWithRetry(isCancelled = () => false, delays = RESTORE_RETRY_DELAYS_MS) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await api.auth.me();
    } catch (err) {
      if (isSessionInvalid(err) || attempt >= delays.length || isCancelled()) throw err;
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
      if (isCancelled()) return null;
    }
  }
}

/**
 * useAuth — manages authentication state for the whole app.
 *
 * On mount: reads the stored token, validates it with GET /auth/me.
 * Mijozlar USMS SMS orqali kiradi; Telegram auth esa akkauntdagi eski bog‘lash oqimlari uchun saqlanadi.
 * Xatolar chaqiruvchi ekranga uzatiladi (ekran o'zi lokalizatsiya qiladi).
 *
 * Returns SMS login and retained Telegram account-link helpers alongside session operations.
 *   isLoading    — initial session restore only (full-screen loader)
 *   isSubmitting — verify request in flight (inline button state)
 */
export default function useAuth() {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  // `isLoading` only covers the initial session restore (AppNavigator shows a
  // full-screen loader for it). Submits use `isSubmitting` so the auth screen is
  // not unmounted mid-request — remounting it dropped focus, closed the keyboard
  // and wiped the typed code on a failed attempt.
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // ─── Session expiry: bounce back to the login screen ────────────────────────
  useEffect(() => {
    api.auth.onSessionExpired(() => {
      storage.removeItem(USER_CACHE_KEY);
      setUser(null);
      setIsAuthenticated(false);
    });
  }, []);

  // ─── Restore session on mount ────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    let cached = null;
    let fastTimer = null;

    async function restoreSession() {
      try {
        // Eski AsyncStorage tokenlarini (shifrlanmagan) SecureStore'ga bir
        // martalik ko'chirish — token o'qishdan oldin, aks holda eski
        // qurilmadagi foydalanuvchi sessiyasi "yo'qolgan" bo'lib ko'rinadi
        await storage.migrateTokensToSecureStore();
        if (cancelled) return;

        const token = await storage.getToken();
        if (!token) {
          if (!cancelled) setIsLoading(false);
          return;
        }

        // Validate token against the server. Tarmoq/server xatosida bir necha marta qayta urinamiz.
        // Sekin internetda (har urinish 15 s gacha) splash qotib qolmasin: saqlangan profil bo'lsa
        // RESTORE_FAST_MS dan keyin u bilan ochamiz, server javobi kelgach profil yangilanadi.
        cached = await readCachedUser();
        if (cancelled) return;
        if (cached) {
          fastTimer = setTimeout(() => {
            if (cancelled) return;
            setUser((current) => current || cached);
            setIsAuthenticated(true);
            setIsLoading(false);
          }, RESTORE_FAST_MS);
        }
        const me = await meWithRetry(() => cancelled);
        if (!cancelled && me) {
          setUser(me);
          setIsAuthenticated(true);
        }
      } catch (err) {
        // Faqat sessiya haqiqatan yaroqsiz bo'lsa (401/403) tokenlar o'chiriladi. Internet yo'q yoki backend
        // vaqtincha ishlamasa tokenlar saqlanadi va saqlangan profil bilan ochiladi (qayta kirish shart emas)
        if (isSessionInvalid(err)) {
          await storage.removeToken();
          await storage.removeRefreshToken();
          await storage.removeItem(USER_CACHE_KEY);
          if (!cancelled) {
            setUser(null);
            setIsAuthenticated(false);
          }
        } else if (cached && !cancelled) {
          setUser((current) => current || cached);
          setIsAuthenticated(true);
        }
      } finally {
        clearTimeout(fastTimer);
        if (!cancelled) setIsLoading(false);
      }
    }

    restoreSession();
    return () => {
      cancelled = true;
      clearTimeout(fastTimer);
    };
  }, []);

  // ─── USMS SMS orqali mijoz kirishi ───────────────────────────────────────────────────────────────────────────────
  const startSms = useCallback((phone) => api.auth.smsStart(phone), []);

  const verifySms = useCallback(async (challengeId, code) => {
    setIsSubmitting(true);
    try {
      const result = await api.auth.smsVerify(challengeId, code);
      setUser(result.user);
      setIsAuthenticated(true);
      return result;
    } finally {
      setIsSubmitting(false);
    }
  }, []);

  // ─── Eski Telegram OTP yo'llari (akkaunt/raqam bog'lash bilan moslik uchun) ───────────────────────────────────────
  /** So'rov ochadi: { challengeId, deepLink, expiresAt, ... }. Xato chaqiruvchiga uzatiladi. */
  const startTelegram = useCallback(async (phone) => {
    const challenge = await api.auth.telegramStart(phone);
    // Test raqami: server kodsiz kiritdi — ekranga o'tmasdan sessiyani yoqamiz
    if (challenge?.loggedIn) {
      setUser(challenge.user);
      setIsAuthenticated(true);
      return challenge;
    }
    if (!isValidChallenge(challenge)) throw new Error('Unexpected Telegram challenge response');
    return challenge;
  }, []);

  /**
   * Botdagi kodni tekshiradi. Muvaffaqiyatda sessiya saqlanadi va `isAuthenticated` o'zgaradi —
   * yangi hisob uchun AppNavigator ism/jins/yosh qadamlarini o'zi ko'rsatadi (ism "Yangi mijoz").
   */
  const verifyTelegram = useCallback(async (challengeId, code) => {
    setIsSubmitting(true);
    try {
      const result = await api.auth.telegramVerify(challengeId, code);
      setUser(result.user);
      setIsAuthenticated(true);
      return result;
    } finally {
      setIsSubmitting(false);
    }
  }, []);

  // ─── Logout ──────────────────────────────────────────────────────────────────
  const logout = useCallback(async () => {
    try {
      await api.auth.logout();
    } catch {
      // Server-side logout errors are non-fatal — clear locally regardless
    } finally {
      await storage.removeItem(USER_CACHE_KEY);
      setUser(null);
      setIsAuthenticated(false);
    }
  }, []);

  // Profil o'zgarsa — keyingi ochilish uchun nusxasi saqlanadi
  useEffect(() => {
    if (user?.id) storage.setItem(USER_CACHE_KEY, JSON.stringify(user));
  }, [user]);

  // ─── Refresh profile from the server ─────────────────────────────────────────
  const refreshUser = useCallback(async () => {
    const me = await api.auth.me();
    setUser(me);
    return me;
  }, []);

  // ─── Update profile measurements (PATCH /auth/me — server is the source of truth) ─
  /** Xatoni (ApiError) chaqiruvchiga uzatadi — ekran o'zi ko'rsatadi */
  const updateUser = useCallback(async (fields) => {
    const updated = await api.auth.updateMe(pickProfileFields(fields));
    setUser(updated);
    return updated;
  }, []);

  return {
    user,
    isLoading,
    isSubmitting,
    isAuthenticated,
    startSms,
    verifySms,
    startTelegram,
    verifyTelegram,
    logout,
    refreshUser,
    updateUser,
  };
}

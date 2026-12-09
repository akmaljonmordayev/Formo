/**
 * API manzilini aniqlash.
 *
 * Muammo: mobile/.env da EXPO_PUBLIC_API_URL=http://<kompyuter-IP>:3001/api yoziladi, lekin Wi-Fi
 * almashsa kompyuter IP'si o'zgaradi va ilova eski IP'ga ulanib "fetch failed / canceled" beradi.
 * Yechim (faqat dev): API manzili sozlanmagan bo'lsa, Metro xostidagi lokal backend ishlatiladi.
 * Production build (__DEV__ false) odatdagi api.formo.uz manzilini ishlatadi.
 */
export const DEFAULT_API_URL = 'https://api.formo.uz/api';

const PRIVATE_HOST = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/;

/** "http://192.168.1.42:8081/" → "192.168.1.42" (yoki null) */
export function hostOf(url) {
  const m = /^https?:\/\/\[?([^\]/:]+)\]?(?::\d+)?/i.exec(String(url || ''));
  return m ? m[1] : null;
}

/**
 * @param {string|undefined} envUrl   EXPO_PUBLIC_API_URL
 * @param {string|null} devServerUrl  Metro manzili (dev'da), masalan "http://192.168.1.42:8081/"
 */
export function resolveApiUrl(envUrl, devServerUrl = null) {
  const configuredUrl = String(envUrl || '').trim().replace(/\/+$/, '');
  let url = configuredUrl || DEFAULT_API_URL;
  if (!url.endsWith('/api')) url = `${url}/api`;

  const envHost = hostOf(url);
  const devHost = hostOf(devServerUrl);
  // Expo dev'da URL yo'q bo'lsa production API'ga auth so'rovi yubormaymiz.
  if (!configuredUrl && devHost) return `http://${devHost}:3001/api`;
  // Emulyator (10.0.2.2) yoki brauzer (localhost) Metro'si — almashtirish shart emas
  if (envHost && devHost && devHost !== 'localhost' && devHost !== '127.0.0.1' && PRIVATE_HOST.test(envHost) && envHost !== devHost) {
    url = url.replace(envHost, devHost);
  }
  return url;
}

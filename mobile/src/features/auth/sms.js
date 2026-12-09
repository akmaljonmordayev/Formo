export function smsAuthErrorText(err, t) {
  if (err?.status === 429) return t('tooManyAttempts');
  if (err?.status === 503 || err?.status >= 500) return t('smsUnavailable');
  if (err?.status === 401) return t('otpCodeWrong');
  if (err?.status === 403 || err?.status === 409 || err?.status === 400) return err.message || t('smsUnavailable');
  if (err instanceof TypeError || /network request failed|fetch failed/i.test(err?.message || '')) return t('networkError');
  return err?.message || t('smsUnavailable');
}

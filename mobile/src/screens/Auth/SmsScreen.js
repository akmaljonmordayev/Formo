import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { KeyboardAvoider, KeyboardAwareScrollView } from '../../components/ui/KeyboardAware';
import { useToast } from '../../components/ui/Toast';
import { authColors, fonts } from '../../components/ui/AuthUi';
import { themedStyles } from '../../constants/theme';
import { cleanCode, formatCountdown, secondsUntil, TELEGRAM_CODE_LENGTH } from '../../features/auth/telegram';
import { smsAuthErrorText } from '../../features/auth/sms';

export default function SmsScreen({ phone, challenge, auth, t, onNewRequest, onBack }) {
  const codeLength = challenge.codeLength === 6 ? 6 : TELEGRAM_CODE_LENGTH;
  const cellKeys = Array.from({ length: codeLength }, (_, i) => `cell-${i}`);
  const toast = useToast();

  const [code, setCode] = useState('');
  const [errorText, setErrorText] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [focused, setFocused] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [resendAt, setResendAt] = useState(
    Date.now() + (challenge.resendAfterSec || 60) * 1000,
  );

  const inputRef = useRef(null);
  const verifyingRef = useRef(false);
  const lastAutoRef = useRef(null);

  useEffect(() => {
    setCode('');
    setErrorText(null);
    setNow(Date.now());
    setResendAt(Date.now() + (challenge.resendAfterSec || 60) * 1000);
    lastAutoRef.current = null;
    setTimeout(() => inputRef.current?.focus(), 300);
  }, [challenge.challengeId, challenge.resendAfterSec]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const secondsLeft = secondsUntil(challenge.expiresAt, now);
  const expired = secondsLeft <= 0;
  const cooldownLeft = Math.max(0, Math.ceil((resendAt - now) / 1000));

  const verify = useCallback(async (finalCode) => {
    if (secondsUntil(challenge.expiresAt) <= 0) {
      setErrorText(t('smsExpired'));
      return;
    }
    verifyingRef.current = true;
    setVerifying(true);
    setErrorText(null);
    try {
      await auth.verifySms(challenge.challengeId, finalCode);
      toast.show(t('tgSignedIn'), 'success');
    } catch (err) {
      setErrorText(smsAuthErrorText(err, t));
      setCode('');
      lastAutoRef.current = null;
    } finally {
      verifyingRef.current = false;
      setVerifying(false);
    }
  }, [auth, challenge.challengeId, challenge.expiresAt, t, toast]);

  const handleCodeChange = useCallback((text) => {
    if (verifyingRef.current) return;
    const cleaned = cleanCode(text, codeLength);
    setCode(cleaned);
    setErrorText(null);
    if (cleaned.length < codeLength) {
      lastAutoRef.current = null;
    } else if (cleaned !== lastAutoRef.current) {
      lastAutoRef.current = cleaned;
      verify(cleaned);
    }
  }, [verify, codeLength]);

  const requestNew = useCallback(async () => {
    if (requesting || cooldownLeft > 0) return;
    setRequesting(true);
    setErrorText(null);
    try {
      await onNewRequest();
    } catch (err) {
      setErrorText(smsAuthErrorText(err, t));
    } finally {
      setRequesting(false);
    }
  }, [requesting, cooldownLeft, onNewRequest, t]);

  const activeIndex = Math.min(code.length, codeLength - 1);

  const getSubtitle = () => {
    if (challenge.reviewLogin) {
      return t(Platform.OS === 'ios' ? 'reviewLoginSubIos' : 'reviewLoginSub');
    }
    if (challenge.demoCode) {
      return t('smsDemoSub').replace('{phone}', challenge.maskedPhone || phone);
    }
    return t('smsSub').replace('{phone}', challenge.maskedPhone || phone);
  };

  const getHintText = () => {
    if (challenge.reviewLogin) {
      return t(Platform.OS === 'ios' ? 'reviewLoginExplainIos' : 'reviewLoginExplain');
    }
    if (challenge.demoCode) return t('smsDemoExplain');
    return t('smsSentHint').replace('{n}', String(codeLength));
  };

  return (
    <SafeAreaView style={s.safe}>
      <KeyboardAvoider style={s.flex}>
        <KeyboardAwareScrollView
          contentContainerStyle={s.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* ── Top bar ── */}
          <View style={s.topBar}>
            <Pressable
              onPress={onBack}
              hitSlop={8}
              style={({ pressed }) => [s.backBtn, pressed && s.pressed]}
            >
              <MaterialCommunityIcons name="arrow-left" size={20} color={authColors.text} />
            </Pressable>
          </View>

          {/* ── Header ── */}
          <View style={s.header}>
            <View style={s.badge}>
              <MaterialCommunityIcons name="shield-key-outline" size={28} color={authColors.teal} />
            </View>
            <Text style={s.title}>{t('smsTitle')}</Text>
            <Text style={s.subtitle}>{getSubtitle()}</Text>

            {/* Raqamni o'zgartirish */}
            <Pressable onPress={onBack} hitSlop={6} style={s.changeBtn}>
              <MaterialCommunityIcons name="pencil-outline" size={14} color={authColors.accent} />
              <Text style={s.changeTxt}>{t('changeNumber')}</Text>
            </Pressable>
          </View>

          {/* ── Hint banner ── */}
          <View style={s.hintBanner}>
            <View style={s.hintIcon}>
              <MaterialCommunityIcons name="message-check-outline" size={18} color={authColors.teal} />
            </View>
            <Text style={s.hintTxt}>{getHintText()}</Text>
          </View>

          {/* Demo kod banner */}
          {Boolean(challenge.demoCode) && (
            <View style={s.demoBanner}>
              <MaterialCommunityIcons name="flask-outline" size={16} color={authColors.accent} />
              <Text style={s.demoTxt}>
                {t('smsDemoCode').replace('{code}', challenge.demoCode)}
              </Text>
            </View>
          )}

          {/* ── OTP cells ── */}
          <View style={s.cellsWrap}>
            <View style={s.cellsRow} pointerEvents="none">
              {cellKeys.map((key, i) => {
                const char = code[i] || '';
                const isActive = focused && !verifying && i === activeIndex && !char;
                const isFilled = Boolean(char);
                return (
                  <View
                    key={key}
                    style={[
                      s.cell,
                      isActive && s.cellActive,
                      isFilled && s.cellFilled,
                      Boolean(errorText) && s.cellError,
                    ]}
                  >
                    {isFilled ? (
                      <Text style={s.cellTxt}>{char}</Text>
                    ) : isActive ? (
                      <View style={s.cursor} />
                    ) : (
                      <View style={s.cellDot} />
                    )}
                  </View>
                );
              })}
            </View>

            {/* Ko'rinmas input — position properties alohida yozilgan, spread emas */}
            <TextInput
              ref={inputRef}
              value={code}
              onChangeText={handleCodeChange}
              editable={!expired && !verifying}
              keyboardType="number-pad"
              maxLength={codeLength}
              caretHidden
              contextMenuHidden
              autoCorrect={false}
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              accessibilityLabel={t('otpLabel')}
              style={s.overlayInput}
            />
          </View>

          {/* ── Holat xabarlari ── */}
          <View style={s.statusArea}>
            {Boolean(errorText) && (
              <View style={s.errRow}>
                <MaterialCommunityIcons name="alert-circle-outline" size={16} color={authColors.danger} />
                <Text style={s.errTxt}>{errorText}</Text>
              </View>
            )}

            {verifying && (
              <View style={s.verifyingRow}>
                <View style={s.spinnerDot} />
                <Text style={s.verifyingTxt}>{t('verifying')}</Text>
              </View>
            )}

            {expired && !errorText && (
              <View style={s.errRow}>
                <MaterialCommunityIcons name="clock-alert-outline" size={16} color={authColors.danger} />
                <Text style={s.errTxt}>{t('smsExpired')}</Text>
              </View>
            )}
          </View>

          {/* ── Timer + Resend ── */}
          <View style={s.timerCard}>
            <View style={s.timerRow}>
              <MaterialCommunityIcons name="timer-sand" size={16} color={authColors.muted} />
              {!expired ? (
                <Text style={s.timerTxt}>
                  {t('tgExpiresIn')}{' '}
                  <Text style={s.timerVal}>{formatCountdown(secondsLeft)}</Text>
                </Text>
              ) : (
                <Text style={s.timerTxt}>{t('smsExpired')}</Text>
              )}
            </View>

            <View style={s.resendRow}>
              {cooldownLeft > 0 ? (
                <View style={s.cooldownWrap}>
                  <MaterialCommunityIcons name="clock-outline" size={14} color={authColors.muted} />
                  <Text style={s.cooldownTxt}>
                    {t('smsResendIn')}{' '}
                    <Text style={s.cooldownVal}>{formatCountdown(cooldownLeft)}</Text>
                  </Text>
                </View>
              ) : (
                <Pressable
                  onPress={requestNew}
                  disabled={requesting}
                  hitSlop={10}
                  style={({ pressed }) => [s.resendBtn, pressed && s.pressed, requesting && s.dimmed]}
                >
                  <MaterialCommunityIcons name="refresh" size={16} color={authColors.accent} />
                  <Text style={s.resendTxt}>
                    {requesting ? t('verifying') : t('smsResend')}
                  </Text>
                </Pressable>
              )}
            </View>
          </View>

          {/* ── Yordam ── */}
          <View style={s.helpNote}>
            <MaterialCommunityIcons name="information-outline" size={16} color={authColors.tealText} />
            <Text style={s.helpTxt}>{t('smsHelp')}</Text>
          </View>
        </KeyboardAwareScrollView>
      </KeyboardAvoider>
    </SafeAreaView>
  );
}

const s = themedStyles(() => ({
  safe: {
    flex: 1,
    backgroundColor: authColors.bg,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    paddingBottom: 32,
  },
  pressed: {
    opacity: 0.65,
  },
  dimmed: {
    opacity: 0.4,
  },

  /* top */
  topBar: {
    paddingHorizontal: 18,
    paddingTop: 8,
    minHeight: 52,
    justifyContent: 'center',
  },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: authColors.field,
    borderWidth: 1,
    borderColor: authColors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* header */
  header: {
    paddingHorizontal: 24,
    paddingTop: 4,
    gap: 8,
  },
  badge: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: authColors.tealSoft,
    borderWidth: 1.5,
    borderColor: 'rgba(25,167,161,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
    shadowColor: authColors.teal,
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 4,
  },
  title: {
    color: authColors.text,
    fontFamily: fonts.display,
    fontSize: 26,
    lineHeight: 31,
    letterSpacing: -0.3,
  },
  subtitle: {
    color: authColors.muted,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
  },
  changeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  changeTxt: {
    color: authColors.accent,
    fontFamily: fonts.bodyMedium,
    fontSize: 14,
  },

  /* hint */
  hintBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 24,
    marginTop: 20,
    padding: 14,
    borderRadius: 14,
    backgroundColor: authColors.tealSoft,
  },
  hintIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(25,167,161,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintTxt: {
    flex: 1,
    color: authColors.tealText,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
  },

  demoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginHorizontal: 24,
    marginTop: 10,
    padding: 13,
    borderRadius: 13,
    backgroundColor: 'rgba(242,163,58,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(242,163,58,0.28)',
  },
  demoTxt: {
    flex: 1,
    color: authColors.accent,
    fontFamily: fonts.bodySemi,
    fontSize: 13,
  },

  /* cells */
  cellsWrap: {
    marginTop: 28,
    marginHorizontal: 24,
  },
  cellsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cell: {
    flex: 1,
    height: 68,
    borderRadius: 18,
    backgroundColor: authColors.field,
    borderWidth: 1.5,
    borderColor: authColors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellActive: {
    borderColor: authColors.accent,
    backgroundColor: authColors.accentSoft,
  },
  cellFilled: {
    borderColor: authColors.teal,
    backgroundColor: authColors.tealSoft,
  },
  cellError: {
    borderColor: 'rgba(232,84,63,0.6)',
    backgroundColor: authColors.dangerSoft,
  },
  cellTxt: {
    color: authColors.text,
    fontFamily: fonts.numeric,
    fontSize: 34,
    lineHeight: 40,
  },
  cursor: {
    width: 2,
    height: 28,
    borderRadius: 1,
    backgroundColor: authColors.accent,
  },
  cellDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: authColors.line,
  },

  /* Ko'rinmas input — position, top, left, right, bottom alohida, spread emas */
  overlayInput: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.011,
    color: 'transparent',
    fontSize: 1,
  },

  /* status */
  statusArea: {
    paddingHorizontal: 24,
    marginTop: 14,
    gap: 8,
  },
  errRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: authColors.dangerSoft,
    borderWidth: 1,
    borderColor: 'rgba(232,84,63,0.3)',
  },
  errTxt: {
    flex: 1,
    color: authColors.dangerText,
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
  },
  verifyingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  spinnerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: authColors.teal,
  },
  verifyingTxt: {
    color: authColors.muted,
    fontFamily: fonts.body,
    fontSize: 14,
  },

  /* timer card */
  timerCard: {
    marginHorizontal: 24,
    marginTop: 20,
    padding: 16,
    borderRadius: 16,
    backgroundColor: authColors.field,
    borderWidth: 1,
    borderColor: authColors.line,
    gap: 12,
  },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timerTxt: {
    color: authColors.muted,
    fontFamily: fonts.body,
    fontSize: 14,
  },
  timerVal: {
    color: authColors.text,
    fontFamily: fonts.bodySemi,
  },
  resendRow: {
    borderTopWidth: 1,
    borderTopColor: authColors.line,
    paddingTop: 12,
  },
  cooldownWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  cooldownTxt: {
    color: authColors.muted,
    fontFamily: fonts.body,
    fontSize: 13,
  },
  cooldownVal: {
    color: authColors.text,
    fontFamily: fonts.bodySemi,
  },
  resendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    alignSelf: 'flex-start',
  },
  resendTxt: {
    color: authColors.accent,
    fontFamily: fonts.bodySemi,
    fontSize: 14,
  },

  /* help */
  helpNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    marginHorizontal: 24,
    marginTop: 16,
    padding: 13,
    borderRadius: 13,
    backgroundColor: authColors.tealSoft,
  },
  helpTxt: {
    flex: 1,
    color: authColors.tealText,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
  },
}));

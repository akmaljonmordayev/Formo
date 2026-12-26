import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { KeyboardAvoider, KeyboardAwareScrollView } from '../../components/ui/KeyboardAware';
import LegalModal from '../../components/ui/LegalModal';
import { authColors, fonts } from '../../components/ui/AuthUi';
import { themedStyles } from '../../constants/theme';
import { smsAuthErrorText } from '../../features/auth/sms';

function formatPhone(digits) {
  const d = digits.slice(0, 9);
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(' ');
}

function toLocalDigits(text) {
  let d = text.replace(/\D/g, '');
  if (d.length > 9 && d.startsWith('998')) d = d.slice(3);
  if (d.length > 9 && d.startsWith('8')) d = d.slice(1);
  return d.slice(0, 9);
}

const HOW_STEPS = [
  { icon: 'cellphone-text', key: 'loginHow1' },
  { icon: 'message-text-outline', key: 'loginHow2' },
  { icon: 'shield-check-outline', key: 'loginHow3' },
];

export default function PhoneScreen({ auth, t, language, initialPhone = '', onBack, onSmsStarted }) {
  const [digits, setDigits] = useState(() => toLocalDigits(initialPhone));
  const [agree, setAgree] = useState(false);
  const [legalTab, setLegalTab] = useState(null);
  const [loading, setLoading] = useState(false);
  const [focused, setFocused] = useState(false);
  const [errorText, setErrorText] = useState(null);

  const phoneRef = useRef(null);
  const isComplete = digits.length === 9;
  const canSubmit = isComplete && agree && !loading;

  const handleDigitsChange = useCallback((text) => {
    setDigits(toLocalDigits(text));
    setErrorText(null);
  }, []);

  const handleContinue = useCallback(async () => {
    if (loading) return;
    if (!isComplete) { setErrorText(t('phoneInvalid')); return; }
    if (!agree) { setErrorText(t('agreeRequired')); return; }
    setLoading(true);
    setErrorText(null);
    try {
      const challenge = await auth.startSms(digits);
      if (challenge?.loggedIn) return;
      onSmsStarted?.({ phone: digits, challenge });
    } catch (err) {
      setErrorText(smsAuthErrorText(err, t));
    } finally {
      setLoading(false);
    }
  }, [loading, isComplete, agree, auth, digits, onSmsStarted, t]);

  const helper =
    digits.length > 0 && !isComplete
      ? t('phoneDigitsLeft').replace('{n}', String(9 - digits.length))
      : null;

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
            {Boolean(onBack) && (
              <Pressable
                onPress={onBack}
                hitSlop={8}
                style={({ pressed }) => [s.backBtn, pressed && s.pressed]}
              >
                <MaterialCommunityIcons name="arrow-left" size={20} color={authColors.text} />
              </Pressable>
            )}
          </View>

          {/* ── Header ── */}
          <View style={s.header}>
            <View style={s.badgeWrap}>
              <View style={s.badge}>
                <MaterialCommunityIcons name="message-text-outline" size={28} color={authColors.teal} />
              </View>
            </View>
            <Text style={s.title}>{t('phoneTitle')}</Text>
            <Text style={s.subtitle}>{t('phoneSubTelegram')}</Text>
          </View>

          {/* ── Phone input ── */}
          <View style={s.form}>
            <Text style={s.label}>{t('phone')}</Text>

            <Pressable
              collapsable={false}
              onPress={() => phoneRef.current?.focus()}
              style={[
                s.phoneRow,
                focused && s.phoneRowFocused,
                Boolean(errorText) && s.phoneRowError,
              ]}
            >
              <View style={s.prefixWrap}>
                <Text style={s.flagEmoji}>🇺🇿</Text>
                <Text style={s.prefix}>+998</Text>
              </View>
              <View style={s.divider} />

              <TextInput
                ref={phoneRef}
                value={formatPhone(digits)}
                onChangeText={handleDigitsChange}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                placeholder="90 123 45 67"
                placeholderTextColor={authColors.placeholder}
                keyboardType="phone-pad"
                maxLength={17}
                autoCorrect={false}
                autoComplete="tel"
                textContentType="telephoneNumber"
                importantForAutofill="yes"
                selectionColor={authColors.accent}
                returnKeyType="done"
                onSubmitEditing={handleContinue}
                style={s.phoneInput}
              />

              {isComplete && (
                <View style={s.checkIcon}>
                  <MaterialCommunityIcons name="check" size={16} color={authColors.teal} />
                </View>
              )}
            </Pressable>

            {/* Helper / error */}
            {Boolean(helper) && !errorText && (
              <Text style={s.helper}>{helper}</Text>
            )}
            {Boolean(errorText) && (
              <View style={s.errRow}>
                <MaterialCommunityIcons name="alert-circle-outline" size={15} color={authColors.danger} />
                <Text style={s.errTxt}>{errorText}</Text>
              </View>
            )}

            {/* Qanday ishlaydi */}
            <View style={s.howCard}>
              <Text style={s.howLabel}>Qanday ishlaydi</Text>
              <View style={s.howSteps}>
                {HOW_STEPS.map((st, i) => (
                  <React.Fragment key={st.key}>
                    {i > 0 && (
                      <MaterialCommunityIcons name="chevron-right" size={14} color={authColors.line} />
                    )}
                    <View style={s.howStep}>
                      <View style={s.howIconWrap}>
                        <MaterialCommunityIcons name={st.icon} size={18} color={authColors.tealText} />
                      </View>
                      <Text style={s.howTxt} numberOfLines={2}>{t(st.key)}</Text>
                    </View>
                  </React.Fragment>
                ))}
              </View>
            </View>
          </View>

          <View style={s.spacer} />

          {/* ── Actions ── */}
          <View style={s.actions}>
            {/* Rozilik */}
            <Pressable
              onPress={() => { setAgree((v) => !v); setErrorText(null); }}
              style={s.agreeRow}
              hitSlop={6}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: agree }}
            >
              <View style={[s.checkbox, agree && s.checkboxOn]}>
                {agree && (
                  <MaterialCommunityIcons name="check-bold" size={13} color={authColors.bg} />
                )}
              </View>
              <Text style={s.agreeTxt}>
                <Text
                  style={s.agreeLink}
                  onPress={() => setLegalTab('offer')}
                  accessibilityRole="link"
                >
                  {t('agreeOffer')}
                </Text>
                {t('agreeAnd')}
                <Text
                  style={s.agreeLink}
                  onPress={() => setLegalTab('privacy')}
                  accessibilityRole="link"
                >
                  {t('agreePrivacy')}
                </Text>
                {t('agreeTail')}
              </Text>
            </Pressable>

            <LegalModal
              visible={legalTab != null}
              initialTab={legalTab || 'offer'}
              language={language}
              t={t}
              onClose={() => setLegalTab(null)}
              onAccept={() => { setAgree(true); setErrorText(null); setLegalTab(null); }}
            />

            {/* CTA */}
            <Pressable
              onPress={handleContinue}
              disabled={loading}
              accessibilityRole="button"
              accessibilityState={{ disabled: !canSubmit, busy: loading }}
              style={({ pressed }) => [
                s.cta,
                !canSubmit && !loading && s.ctaOff,
                pressed && canSubmit && s.ctaPressed,
              ]}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <>
                  <MaterialCommunityIcons name="message-text-outline" size={20} color="#fff" />
                  <Text style={s.ctaTxt}>{t('telegramContinue')}</Text>
                </>
              )}
            </Pressable>

            {/* Privacy note */}
            <View style={s.privacyRow}>
              <MaterialCommunityIcons name="lock-outline" size={13} color={authColors.placeholder} />
              <Text style={s.privacyTxt}>{t('loginPrivacy')}</Text>
            </View>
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
    paddingBottom: 16,
  },
  pressed: {
    opacity: 0.65,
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
    gap: 10,
  },
  badgeWrap: {
    marginBottom: 4,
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

  /* form */
  form: {
    paddingHorizontal: 24,
    paddingTop: 24,
    gap: 8,
  },
  label: {
    color: authColors.soft,
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    marginBottom: 2,
  },

  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 62,
    borderRadius: 16,
    backgroundColor: authColors.field,
    borderWidth: 1.5,
    borderColor: authColors.lineStrong,
    paddingHorizontal: 16,
    gap: 12,
  },
  phoneRowFocused: {
    borderColor: authColors.accent,
  },
  phoneRowError: {
    borderColor: 'rgba(232,84,63,0.65)',
  },

  prefixWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  flagEmoji: {
    fontSize: 18,
  },
  prefix: {
    color: authColors.muted,
    fontFamily: fonts.bodyMedium,
    fontSize: 18,
  },
  divider: {
    width: 1,
    height: 24,
    backgroundColor: authColors.lineStrong,
  },

  phoneInput: {
    flex: 1,
    height: '100%',
    paddingVertical: 0,
    color: authColors.text,
    fontFamily: fonts.bodyMedium,
    fontSize: 20,
    letterSpacing: 1,
  },
  checkIcon: {
    width: 28,
    height: 28,
    borderRadius: 999,
    backgroundColor: authColors.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },

  helper: {
    color: authColors.muted,
    fontFamily: fonts.body,
    fontSize: 12,
    paddingLeft: 4,
    marginTop: 2,
  },
  errRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 11,
    backgroundColor: authColors.dangerSoft,
    borderWidth: 1,
    borderColor: 'rgba(232,84,63,0.3)',
    marginTop: 2,
  },
  errTxt: {
    flex: 1,
    color: authColors.dangerText,
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
  },

  /* how card */
  howCard: {
    marginTop: 14,
    borderRadius: 16,
    backgroundColor: authColors.field,
    borderWidth: 1,
    borderColor: authColors.line,
    padding: 14,
    gap: 10,
  },
  howLabel: {
    color: authColors.muted,
    fontFamily: fonts.bodyMedium,
    fontSize: 11,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  howSteps: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  howStep: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  howIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: authColors.tealSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  howTxt: {
    color: authColors.soft,
    fontFamily: fonts.bodyMedium,
    fontSize: 11,
    lineHeight: 15,
    textAlign: 'center',
  },

  spacer: {
    flex: 1,
    minHeight: 20,
  },

  /* actions */
  actions: {
    paddingHorizontal: 24,
    gap: 14,
    paddingBottom: 8,
  },

  agreeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: authColors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxOn: {
    backgroundColor: authColors.accent,
    borderColor: authColors.accent,
  },
  agreeTxt: {
    flex: 1,
    color: authColors.soft,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 20,
  },
  agreeLink: {
    color: authColors.accent,
    textDecorationLine: 'underline',
  },

  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 58,
    borderRadius: 18,
    backgroundColor: authColors.teal,
    shadowColor: authColors.teal,
    shadowOpacity: 0.3,
    shadowRadius: 14,
    elevation: 7,
  },
  ctaOff: {
    opacity: 0.38,
    shadowOpacity: 0,
  },
  ctaPressed: {
    backgroundColor: '#13908A',
    shadowOpacity: 0.1,
  },
  ctaTxt: {
    color: '#fff',
    fontFamily: fonts.bodySemi,
    fontSize: 16,
  },

  privacyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    paddingHorizontal: 2,
  },
  privacyTxt: {
    flex: 1,
    color: authColors.placeholder,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
  },
}));

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { KeyboardAvoider, KeyboardAwareScrollView } from '../../components/ui/KeyboardAware';
import { AuthTitle, BackButton, ErrorNote, InfoNote, authColors } from '../../components/ui/AuthUi';
import { useToast } from '../../components/ui/Toast';
import { fonts, themedStyles } from '../../constants/theme';
import { cleanCode, formatCountdown, secondsUntil, TELEGRAM_CODE_LENGTH } from '../../features/auth/telegram';
import { smsAuthErrorText } from '../../features/auth/sms';

export default function SmsScreen({ phone, challenge, auth, t, onNewRequest, onBack }) {
  const codeLength = challenge.codeLength === 6 ? 6 : TELEGRAM_CODE_LENGTH;
  const cellKeys = Array.from({ length: codeLength }, (_, i) => `sms-cell-${i}`);
  const toast = useToast();
  const [code, setCode] = useState('');
  const [errorText, setErrorText] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [focused, setFocused] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [resendAt, setResendAt] = useState(Date.now() + (challenge.resendAfterSec || 60) * 1000);
  const inputRef = useRef(null);
  const verifyingRef = useRef(false);
  const lastAutoVerifyRef = useRef(null);

  const secondsLeft = secondsUntil(challenge.expiresAt, now);
  const expired = secondsLeft <= 0;
  const cooldownLeft = Math.max(0, Math.ceil((resendAt - now) / 1000));

  useEffect(() => {
    setCode('');
    setErrorText(null);
    setNow(Date.now());
    setResendAt(Date.now() + (challenge.resendAfterSec || 60) * 1000);
    lastAutoVerifyRef.current = null;
    setTimeout(() => inputRef.current?.focus(), 250);
  }, [challenge.challengeId, challenge.resendAfterSec]);

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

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
      lastAutoVerifyRef.current = null;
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
      lastAutoVerifyRef.current = null;
    } else if (cleaned !== lastAutoVerifyRef.current) {
      lastAutoVerifyRef.current = cleaned;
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
  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoider style={styles.flex}>
        <KeyboardAwareScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.topBar}><BackButton onPress={onBack} label={t('back')} /></View>
          <View style={styles.head}>
            <AuthTitle
              title={t('smsTitle')}
              subtitle={t(challenge.reviewLogin ? (Platform.OS === 'ios' ? 'reviewLoginSubIos' : 'reviewLoginSub') : challenge.demoCode ? 'smsDemoSub' : 'smsSub').replace('{phone}', challenge.maskedPhone || phone)}
            >
              <Pressable onPress={onBack} hitSlop={6} style={styles.changeLink}>
                <Text style={styles.changeText}>{t('changeNumber')}</Text>
              </Pressable>
            </AuthTitle>
          </View>
          <View style={styles.hint}>
            <MaterialCommunityIcons name="message-check-outline" size={19} color={authColors.teal} />
            <Text style={styles.hintText}>{challenge.reviewLogin ? t(Platform.OS === 'ios' ? 'reviewLoginExplainIos' : 'reviewLoginExplain') : challenge.demoCode ? t('smsDemoExplain') : t('smsSentHint').replace('{n}', String(codeLength))}</Text>
          </View>
          {challenge.demoCode ? (
            <View style={styles.demoHint}>
              <MaterialCommunityIcons name="flask-outline" size={18} color={authColors.accent} />
              <Text style={styles.demoText}>{t('smsDemoCode').replace('{code}', challenge.demoCode)}</Text>
            </View>
          ) : null}
          <View style={styles.cellsWrap}>
            <View style={styles.cellsRow} pointerEvents="none">
              {cellKeys.map((cellKey, i) => {
                const char = code[i] || '';
                const active = focused && !verifying && i === activeIndex && !char;
                return <View key={cellKey} style={[styles.cell, active && styles.cellActive, Boolean(errorText) && styles.cellError]}><Text style={styles.cellText}>{char}</Text></View>;
              })}
            </View>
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
              style={styles.overlayInput}
            />
          </View>
          <View style={styles.below}>
            {errorText ? <ErrorNote>{errorText}</ErrorNote> : null}
            {verifying ? <Text style={styles.muted}>{t('verifying')}</Text> : null}
            {expired && !errorText ? <ErrorNote>{t('smsExpired')}</ErrorNote> : null}
            <View style={styles.row}>
              <MaterialCommunityIcons name="timer-outline" size={18} color={authColors.muted} />
              {!expired && <Text style={styles.muted}>{`${t('tgExpiresIn')} `}<Text style={styles.value}>{formatCountdown(secondsLeft)}</Text></Text>}
              <View style={styles.flex} />
              {cooldownLeft > 0 ? <Text style={styles.muted}>{`${t('smsResendIn')} ${formatCountdown(cooldownLeft)}`}</Text> : (
                <Pressable onPress={requestNew} disabled={requesting} hitSlop={10} accessibilityRole="button">
                  <Text style={[styles.link, requesting && styles.dimmed]}>{requesting ? t('verifying') : t('smsResend')}</Text>
                </Pressable>
              )}
            </View>
            <InfoNote icon="information-outline" compact>{t('smsHelp')}</InfoNote>
          </View>
        </KeyboardAwareScrollView>
      </KeyboardAvoider>
    </SafeAreaView>
  );
}

const styles = themedStyles(() => ({
  safe: { flex: 1, backgroundColor: authColors.bg },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, paddingBottom: 24 },
  topBar: { paddingHorizontal: 20, paddingTop: 8 },
  head: { paddingHorizontal: 24, paddingTop: 20 },
  changeLink: { alignSelf: 'flex-start' },
  changeText: { color: authColors.accent, fontFamily: fonts.bodyMedium, fontSize: 15 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 9, marginHorizontal: 24, marginTop: 24, padding: 14, borderRadius: 14, backgroundColor: authColors.tealSoft },
  hintText: { flex: 1, color: authColors.soft, fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  demoHint: { flexDirection: 'row', alignItems: 'center', gap: 9, marginHorizontal: 24, marginTop: 12, padding: 14, borderRadius: 14, backgroundColor: 'rgba(247, 178, 61, 0.12)', borderWidth: 1, borderColor: 'rgba(247, 178, 61, 0.28)' },
  demoText: { flex: 1, color: authColors.accent, fontFamily: fonts.bodySemi, fontSize: 14, lineHeight: 20 },
  cellsWrap: { marginTop: 24, marginHorizontal: 24 },
  cellsRow: { flexDirection: 'row', gap: 10 },
  cell: { flex: 1, height: 64, borderRadius: 16, backgroundColor: authColors.field, borderWidth: 1.5, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  cellActive: { borderColor: authColors.accent },
  cellError: { borderColor: 'rgba(232,84,63,0.6)' },
  cellText: { color: authColors.text, fontFamily: fonts.numericBold, fontSize: 32 },
  overlayInput: { ...ViewStyleAbsoluteFill, opacity: 0.011, color: 'transparent', fontSize: 1 },
  below: { paddingHorizontal: 24, paddingTop: 16, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  muted: { color: authColors.muted, fontFamily: fonts.body, fontSize: 14 },
  value: { color: authColors.text, fontFamily: fonts.bodySemi },
  link: { color: authColors.accent, fontFamily: fonts.bodySemi, fontSize: 15 },
  dimmed: { opacity: 0.45 },
}));

const ViewStyleAbsoluteFill = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 };

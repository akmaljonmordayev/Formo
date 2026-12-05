import React, { useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { KeyboardAvoider, KeyboardAwareScrollView } from '../../components/ui/KeyboardAware';
import { AuthTitle, BackButton, ErrorNote, InfoNote, authColors } from '../../components/ui/AuthUi';
import { fonts, themedStyles } from '../../constants/theme';

function formatPhone(phone) {
  return String(phone || '').replace(/(\d{2})(\d{3})(\d{2})(\d{2})/, '$1 $2 $3 $4');
}

/** Test muhitida ishlaydigan ilova ichidagi demo OTP tasdiqlash. */
export default function TelegramScreen({ phone, auth, t, onBack }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy || code.length !== 5) return;
    setBusy(true);
    setError('');
    try {
      await auth.loginWithOtp(phone, code);
    } catch (err) {
      setError(err?.status === 401 ? t('otpCodeWrong') : (err?.message || t('tgUnavailable')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoider style={styles.flex}>
        <KeyboardAwareScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}><BackButton onPress={onBack} label={t('changeNumber')} /></View>
          <View style={styles.content}>
            <View style={styles.badge}><MaterialCommunityIcons name="shield-key-outline" size={28} color={authColors.teal} /></View>
            <AuthTitle title={t('otpTitle')} subtitle={t('otpSubtitle').replace('{phone}', formatPhone(phone))} />
            <Text style={styles.label}>{t('otpLabel')}</Text>
            <TextInput
              value={code}
              onChangeText={(value) => { setCode(value.replace(/\D/g, '').slice(0, 5)); setError(''); }}
              keyboardType="number-pad"
              maxLength={5}
              autoFocus
              placeholder="•••••"
              placeholderTextColor={authColors.placeholder}
              accessibilityLabel={t('otpLabel')}
              style={styles.input}
            />
            {error ? <ErrorNote>{error}</ErrorNote> : null}
            <InfoNote>{t('otpDemoHint')} <Text style={styles.demoCode}>76456</Text></InfoNote>
          </View>
          <View style={styles.actions}>
            <Pressable onPress={submit} disabled={busy || code.length !== 5} style={({ pressed }) => [styles.button, (busy || code.length !== 5) && styles.disabled, pressed && styles.pressed]}>
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <><Text style={styles.buttonText}>{t('next')}</Text><MaterialCommunityIcons name="arrow-right" size={22} color="#FFFFFF" /></>}
            </Pressable>
          </View>
        </KeyboardAwareScrollView>
      </KeyboardAvoider>
    </SafeAreaView>
  );
}

const styles = themedStyles(() => ({
  safe: { flex: 1, backgroundColor: authColors.bg },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, paddingBottom: 20 },
  topBar: { paddingHorizontal: 20, paddingTop: 8, minHeight: 52 },
  content: { paddingHorizontal: 24, paddingTop: 36, gap: 18 },
  badge: { width: 56, height: 56, borderRadius: 18, backgroundColor: authColors.tealSoft, borderWidth: 1, borderColor: 'rgba(25,167,161,0.35)', alignItems: 'center', justifyContent: 'center' },
  label: { color: authColors.soft, fontFamily: fonts.bodyMedium, fontSize: 14, marginTop: 12 },
  input: { height: 64, borderRadius: 16, borderWidth: 1.5, borderColor: authColors.lineStrong, backgroundColor: authColors.field, color: authColors.text, fontFamily: fonts.bodySemi, fontSize: 28, letterSpacing: 14, textAlign: 'center' },
  demoCode: { color: authColors.accent, fontFamily: fonts.bodySemi },
  actions: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 24, paddingTop: 28 },
  button: { height: 58, borderRadius: 16, backgroundColor: authColors.teal, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  buttonText: { color: '#FFFFFF', fontFamily: fonts.bodySemi, fontSize: 16 },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.85 },
}));

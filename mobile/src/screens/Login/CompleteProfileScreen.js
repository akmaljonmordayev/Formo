import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  Easing,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { KeyboardAvoider, KeyboardAwareScrollView } from '../../components/ui/KeyboardAware';
import RangeSlider from '../../components/ui/RangeSlider';
import { fonts, isLightTheme, themedStyles } from '../../constants/theme';
import { authColors } from '../../components/ui/AuthUi';
import { errorText as apiErrorText } from '../../utils/errors';
import {
  isNameUnsupportedError,
  joinFullName,
  realFullName,
  splitFullName,
  validateName,
} from '../../utils/userName';

// ─── Chegaralar backend bilan bir xil ────────────────────────────────────────
const AGE    = { min: 3,  max: 100 };
const HEIGHT = { min: 80, max: 210 };
const WEIGHT = { min: 12, max: 150 };
const KIDS_AGE = 14;

const GENDERS = [
  { key: 'MALE',   icon: 'gender-male',   labelKey: 'male'   },
  { key: 'FEMALE', icon: 'gender-female', labelKey: 'female' },
];

const STEP_ORDER = ['gender', 'age', 'body'];

const kidRec = (a) =>
  a <= 3 ? '98' : a <= 5 ? '110' : a <= 7 ? '122' : a <= 9 ? '134' : a <= 11 ? '146' : '158';

const adultRec = (w) =>
  w < 62 ? 'S' : w < 72 ? 'M' : w < 84 ? 'L' : w < 96 ? 'XL' : w < 108 ? 'XXL' : '3XL';

const within = (v, r, fb) =>
  Number.isInteger(v) && v >= r.min && v <= r.max ? v : fb;

const fill = (tpl, vals) =>
  Object.entries(vals).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), tpl);

/* ═══════════════════════════════════════════════════════
   StepProgressBar
══════════════════════════════════════════════════════════ */
function StepProgressBar({ step, total, label, onBack, onSkip, skipLabel }) {
  return (
    <View style={ph.wrap}>
      <View style={ph.row}>
        {/* Back button */}
        <Pressable
          onPress={onBack}
          style={[ph.backBtn, !onBack && ph.hidden]}
          disabled={!onBack}
          hitSlop={8}
        >
          <MaterialCommunityIcons name="arrow-left" size={18} color={authColors.text} />
        </Pressable>

        {/* "Ro'yxatdan o'tish · 1/3" */}
        <Text style={ph.label}>{label} · {step}/{total}</Text>

        {/* Skip tugma */}
        {onSkip ? (
          <Pressable onPress={onSkip} hitSlop={8}>
            <Text style={ph.skip}>{skipLabel}</Text>
          </Pressable>
        ) : (
          <View style={ph.backBtn} />
        )}
      </View>

      {/* 3 ta progress bar */}
      <View style={ph.barRow}>
        {Array.from({ length: total }, (_, i) => (
          <View key={i} style={[ph.bar, i < step ? ph.barDone : ph.barEmpty]} />
        ))}
      </View>
    </View>
  );
}

const ph = themedStyles(() => ({
  wrap: { paddingHorizontal: 20, paddingTop: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    gap: 8,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: authColors.field,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hidden: { opacity: 0 },
  label: {
    flex: 1,
    textAlign: 'center',
    color: authColors.muted,
    fontFamily: fonts.bodySemi,
    fontSize: 13,
  },
  skip: {
    color: authColors.muted,
    fontFamily: fonts.bodyMedium,
    fontSize: 13,
    paddingVertical: 10,
  },
  barRow: { flexDirection: 'row', gap: 5 },
  bar: { flex: 1, height: 3, borderRadius: 2 },
  barDone: { backgroundColor: authColors.accent },
  barEmpty: { backgroundColor: authColors.track },
}));

/* ═══════════════════════════════════════════════════════
   Error banner
══════════════════════════════════════════════════════════ */
function ErrBanner({ msg }) {
  if (!msg) return null;
  return (
    <View style={eb.wrap}>
      <MaterialCommunityIcons name="alert-circle-outline" size={16} color={authColors.danger} />
      <Text style={eb.txt}>{msg}</Text>
    </View>
  );
}

const eb = themedStyles(() => ({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(232,84,63,0.35)',
    backgroundColor: authColors.dangerSoft,
  },
  txt: { flex: 1, color: authColors.dangerText, fontFamily: fonts.bodyMedium, fontSize: 13 },
}));

/* ═══════════════════════════════════════════════════════
   PrimaryBtn
   - Tugma rangi: authColors.accent (sariq/oltin)
   - Matn rangi: '#050818' (qora)
   - Ikonlar rangi: '#050818' (qora)
══════════════════════════════════════════════════════════ */
function PrimaryBtn({ label, onPress, loading, disabled, arrow, leftIcon }) {
  const off = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      style={({ pressed }) => [btn.root, off && btn.off, pressed && !off && btn.pressed]}
    >
      {loading ? (
        <Text style={btn.txt}>···</Text>
      ) : (
        <>
          {leftIcon && (
            <MaterialCommunityIcons name={leftIcon} size={20} color="#050818" />
          )}
          <Text style={btn.txt}>{label}</Text>
          {arrow && (
            <MaterialCommunityIcons name="arrow-right" size={18} color="#050818" />
          )}
        </>
      )}
    </Pressable>
  );
}

const btn = themedStyles(() => ({
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 56,
    borderRadius: 16,
    backgroundColor: authColors.accent,
    shadowColor: authColors.accent,
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 6,
  },
  off: { opacity: 0.4, shadowOpacity: 0 },
  pressed: { opacity: 0.85, shadowOpacity: 0.1 },
  txt: { color: '#050818', fontFamily: fonts.bodySemi, fontSize: 16 },
}));

/* ═══════════════════════════════════════════════════════
   MAIN — CompleteProfileScreen
══════════════════════════════════════════════════════════ */
export default function CompleteProfileScreen({ auth, t, onSkip, onFinish }) {
  const user = auth.user || {};

  const [step,       setStep]       = useState('gender');
  const [firstName,  setFirstName]  = useState(() => splitFullName(realFullName(user)).first);
  const [lastName,   setLastName]   = useState(() => splitFullName(realFullName(user)).last);
  const [focusFirst, setFocusFirst] = useState(false);
  const [focusLast,  setFocusLast]  = useState(false);
  const [nameSaved,  setNameSaved]  = useState(true);
  const lastRef = useRef(null);

  const [gender, setGender] = useState(user.gender || 'MALE');
  const [age,    setAge]    = useState(within(user.age,    AGE,    25));
  const [height, setHeight] = useState(within(user.height, HEIGHT, 175));
  const [weight, setWeight] = useState(within(user.weight, WEIGHT, 72));

  const [saved,  setSaved]  = useState(null);
  const [saving, setSaving] = useState(false);
  const [error,  setError]  = useState(null);

  const kids    = age < KIDS_AGE;
  const rec     = kids ? kidRec(age) : adultRec(weight);
  const stepIdx = STEP_ORDER.indexOf(step);

  const goBack = () => { setError(null); setStep(STEP_ORDER[stepIdx - 1]); };

  // BackHandler — hardware back orqaga qadam bosadi
  useEffect(() => {
    if (stepIdx <= 0) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!saving) { setError(null); setStep(STEP_ORDER[stepIdx - 1]); }
      return true;
    });
    return () => sub.remove();
  }, [stepIdx, saving]);

  function goNext() {
    setError(null);
    if (step === 'gender') {
      const e = validateName(firstName, lastName, { requireLast: true });
      if (e) { setError(t(e)); return; }
    }
    setStep(STEP_ORDER[stepIdx + 1]);
  }

  async function save(withBody) {
    if (saving) return;
    const fields = { gender, age };
    const fullName = joinFullName(firstName, lastName);
    if (fullName && fullName !== realFullName(user)) fields.fullName = fullName;
    if (withBody) { fields.height = height; fields.weight = weight; }

    setSaving(true);
    setError(null);
    try {
      try {
        await auth.updateUser(fields);
        setNameSaved(true);
      } catch (err) {
        if (!fields.fullName || !isNameUnsupportedError(err)) throw err;
        delete fields.fullName;
        await auth.updateUser(fields);
        setNameSaved(false);
      }
      setSaved(fields);
      setStep('done');
    } catch (err) {
      setError(apiErrorText(err, t));
    } finally {
      setSaving(false);
    }
  }

  // Done ekrani
  if (step === 'done') {
    return (
      <DoneScreen
        auth={auth}
        t={t}
        saved={saved}
        nameSaved={nameSaved}
        kids={kids}
        rec={rec}
        onFinish={onFinish}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StepProgressBar
        label={t('register')}
        step={stepIdx + 1}
        total={STEP_ORDER.length}
        onBack={stepIdx > 0 && !saving ? goBack : null}
        onSkip={
          step === 'body'
            ? () => save(false)
            : step === 'gender' && realFullName(user) && user.gender && user.age
            ? onSkip
            : null
        }
        skipLabel={t('skip')}
      />

      <KeyboardAvoider style={styles.flex}>
        <KeyboardAwareScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >

          {/* ══════════════════════════════════════════
              STEP 1 — Gender
          ══════════════════════════════════════════ */}
          {step === 'gender' && (
            <View style={styles.stepWrap}>
              {/* Sarlavha bloki */}
              <View style={styles.headBlock}>
                <View style={styles.stepIcon}>
                  <MaterialCommunityIcons
                    name="account-outline"
                    size={26}
                    color={authColors.accent}
                  />
                </View>
                <Text style={styles.stepTitle}>{t('regIntroTitle')}</Text>
                <Text style={styles.stepSub}>{t('regIntroSub')}</Text>
              </View>

              {/* Maydonlar */}
              <View style={styles.fields}>
                {/* Ism */}
                <View>
                  <Text style={styles.fieldLabel}>{t('firstName')}</Text>
                  <TextInput
                    value={firstName}
                    onChangeText={(v) => { setFirstName(v); setError(null); }}
                    placeholder={t('firstNamePlaceholder')}
                    placeholderTextColor={authColors.placeholder}
                    autoCapitalize="words"
                    autoCorrect={false}
                    autoComplete="given-name"
                    textContentType="givenName"
                    maxLength={50}
                    returnKeyType="next"
                    submitBehavior="submit"
                    onSubmitEditing={() => lastRef.current?.focus()}
                    onFocus={() => setFocusFirst(true)}
                    onBlur={() => setFocusFirst(false)}
                    selectionColor={authColors.accent}
                    style={[styles.input, focusFirst && styles.inputOn]}
                  />
                </View>

                {/* Familiya */}
                <View>
                  <Text style={styles.fieldLabel}>{t('lastName')}</Text>
                  <TextInput
                    ref={lastRef}
                    value={lastName}
                    onChangeText={(v) => { setLastName(v); setError(null); }}
                    placeholder={t('lastNamePlaceholder')}
                    placeholderTextColor={authColors.placeholder}
                    autoCapitalize="words"
                    autoCorrect={false}
                    autoComplete="family-name"
                    textContentType="familyName"
                    maxLength={50}
                    returnKeyType="done"
                    onFocus={() => setFocusLast(true)}
                    onBlur={() => setFocusLast(false)}
                    selectionColor={authColors.accent}
                    style={[styles.input, focusLast && styles.inputOn]}
                  />
                </View>

                {/* Jins segment: gender-male / gender-female ikonalar bilan */}
                <View>
                  <Text style={styles.fieldLabel}>{t('gender')}</Text>
                  <View style={styles.segment}>
                    {GENDERS.map(({ key, icon, labelKey }) => {
                      const on = gender === key;
                      return (
                        <Pressable
                          key={key}
                          onPress={() => setGender(key)}
                          style={[styles.segOpt, on && styles.segOptOn]}
                        >
                          <MaterialCommunityIcons
                            name={icon}
                            size={20}
                            color={on ? authColors.accent : authColors.muted}
                          />
                          <Text style={[styles.segTxt, on && styles.segTxtOn]}>
                            {t(labelKey)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </View>
            </View>
          )}

          {/* ══════════════════════════════════════════
              STEP 2 — Age
          ══════════════════════════════════════════ */}
          {step === 'age' && (
            <View style={styles.stepWrap}>
              {/* Sarlavha bloki */}
              <View style={styles.headBlock}>
                <View style={styles.stepIconTeal}>
                  <MaterialCommunityIcons
                    name="cake-variant-outline"
                    size={26}
                    color={authColors.teal}
                  />
                </View>
                <Text style={styles.stepTitle}>{t('regAgeTitle')}</Text>
                <Text style={styles.stepSub}>{t('regAgeSub')}</Text>
              </View>

              {/* Yosh karta: minus/plus stepper + katta raqam + slider */}
              <View style={styles.ageCard}>
                <View style={styles.ageRow}>
                  {/* Minus */}
                  <Pressable
                    onPress={() => setAge((a) => Math.max(AGE.min, a - 1))}
                    style={({ pressed }) => [styles.stepper, pressed && styles.stepperPressed]}
                  >
                    <MaterialCommunityIcons name="minus" size={22} color={authColors.text} />
                  </Pressable>

                  {/* Yosh katta raqam — SairaExtraCondensed_800ExtraBold (fonts.numeric) */}
                  <View style={styles.ageValBox}>
                    <Text style={styles.ageNum}>{age}</Text>
                    <Text style={styles.ageUnit}>{t('ageUnit')}</Text>
                  </View>

                  {/* Plus */}
                  <Pressable
                    onPress={() => setAge((a) => Math.min(AGE.max, a + 1))}
                    style={({ pressed }) => [styles.stepper, pressed && styles.stepperPressed]}
                  >
                    <MaterialCommunityIcons name="plus" size={22} color={authColors.text} />
                  </Pressable>
                </View>

                {/* RangeSlider */}
                <View style={styles.sliderRow}>
                  <RangeSlider value={age} min={AGE.min} max={AGE.max} onChange={setAge} />
                </View>
              </View>

              {/* Info note */}
              <View style={styles.infoNote}>
                <MaterialCommunityIcons
                  name={kids ? 'baby-face-outline' : 'tshirt-crew-outline'}
                  size={20}
                  color={authColors.tealText}
                />
                <Text style={styles.infoTxt}>
                  {kids ? t('kidsSizesInfo') : t('adultSizesInfo')}
                </Text>
              </View>
            </View>
          )}

          {/* ══════════════════════════════════════════
              STEP 3 — Body
          ══════════════════════════════════════════ */}
          {step === 'body' && (
            <View style={styles.stepWrap}>
              {/* Sarlavha bloki */}
              <View style={styles.headBlock}>
                <View style={styles.stepIconBlue}>
                  <MaterialCommunityIcons
                    name="human-male-height"
                    size={26}
                    color="#7C9DFF"
                  />
                </View>
                <Text style={styles.stepTitle}>{t('regBodyTitle')}</Text>
                <Text style={styles.stepSub}>{t('regBodySub')}</Text>
              </View>

              <View style={styles.bodyList}>
                {/* Bo'y va vazn metrik kartalar RangeSlider bilan */}
                {[
                  { label: t('height'), value: height, range: HEIGHT, setter: setHeight, unit: t('cmUnit') },
                  { label: t('weight'), value: weight, range: WEIGHT, setter: setWeight, unit: t('kgUnit') },
                ].map((m) => (
                  <View key={m.label} style={styles.metricCard}>
                    <View style={styles.metricTop}>
                      <Text style={styles.metricLabel}>{m.label}</Text>
                      <View style={styles.metricValRow}>
                        <Text style={styles.metricVal}>{m.value}</Text>
                        <Text style={styles.metricUnit}> {m.unit}</Text>
                      </View>
                    </View>
                    <RangeSlider
                      value={m.value}
                      min={m.range.min}
                      max={m.range.max}
                      onChange={m.setter}
                    />
                  </View>
                ))}

                {/* Tavsiya o'lcham — LinearGradient karta */}
                <LinearGradient
                  colors={isLightTheme() ? ['#FFF', '#E4EAF8'] : ['#1A2458', '#111840']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.recCard}
                >
                  <View style={styles.recBadge}>
                    <Text style={styles.recBadgeTxt}>{rec}</Text>
                  </View>
                  <View style={styles.recInfo}>
                    <Text style={styles.recTitle}>{t('recommendedSize')}</Text>
                    <Text style={styles.recNote}>
                      {kids
                        ? fill(t('recNoteKids'),  { age, height })
                        : fill(t('recNoteAdult'), { weight, height })}
                    </Text>
                  </View>
                </LinearGradient>
              </View>
            </View>
          )}

        </KeyboardAwareScrollView>

        {/* Footer */}
        <View style={styles.footer}>
          <ErrBanner msg={error} />
          <PrimaryBtn
            label={step === 'body' ? t('save') : t('nextStep')}
            onPress={step === 'body' ? () => save(true) : goNext}
            loading={saving}
            arrow={step !== 'body'}
            disabled={step === 'gender' && !firstName.trim()}
          />
        </View>
      </KeyboardAvoider>
    </SafeAreaView>
  );
}

/* ═══════════════════════════════════════════════════════
   DoneScreen — alohida funksiya
══════════════════════════════════════════════════════════ */
function DoneScreen({ auth, t, saved, nameSaved, kids, rec, onFinish }) {
  const savedName = realFullName(auth.user);
  const firstName = savedName ? splitFullName(savedName).first : null;
  const initial   = (savedName || 'F').charAt(0).toUpperCase();

  // Animatsiya qiymatlari
  const glowAnim     = useRef(new Animated.Value(0)).current;
  const avatarScale  = useRef(new Animated.Value(0.5)).current;
  const avatarOpacity= useRef(new Animated.Value(0)).current;
  const ringAnim     = useRef(new Animated.Value(0)).current;
  const textAnim     = useRef(new Animated.Value(0)).current;
  const textY        = useRef(new Animated.Value(16)).current;
  const chipsAnim    = useRef(new Animated.Value(0)).current;
  const chipsY       = useRef(new Animated.Value(16)).current;
  const btnAnim      = useRef(new Animated.Value(0)).current;
  const btnY         = useRef(new Animated.Value(16)).current;

  useEffect(() => {
    const seq = [
      () => Animated.timing(glowAnim,
        { toValue: 1, duration: 500, useNativeDriver: true }).start(),
      () => Animated.parallel([
        Animated.spring(avatarScale,
          { toValue: 1, tension: 60, friction: 6, useNativeDriver: true }),
        Animated.timing(avatarOpacity,
          { toValue: 1, duration: 350, useNativeDriver: true }),
      ]).start(),
      () => Animated.timing(ringAnim,
        { toValue: 1, duration: 1000, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(),
      () => Animated.parallel([
        Animated.timing(textAnim,  { toValue: 1, duration: 350, useNativeDriver: true }),
        Animated.timing(textY,     { toValue: 0, duration: 350, useNativeDriver: true }),
      ]).start(),
      () => Animated.parallel([
        Animated.timing(chipsAnim, { toValue: 1, duration: 350, useNativeDriver: true }),
        Animated.timing(chipsY,    { toValue: 0, duration: 350, useNativeDriver: true }),
      ]).start(),
      () => Animated.parallel([
        Animated.timing(btnAnim,   { toValue: 1, duration: 300, useNativeDriver: true }),
        Animated.timing(btnY,      { toValue: 0, duration: 300, useNativeDriver: true }),
      ]).start(),
    ];
    seq.forEach((fn, i) => setTimeout(fn, i * 180));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const ringDeg = ringAnim.interpolate({
    inputRange:  [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  // 4 ta chip: yosh / bo'y / vazn / o'lcham
  const chips = [
    { icon: 'cake-variant-outline',  label: t('chipAge'),    value: saved?.age,                                          color: '#F2A33A' },
    { icon: 'human-male-height',     label: t('chipHeight'), value: saved?.height,                                       color: '#19A7A1' },
    { icon: 'weight-kilogram',       label: t('chipWeight'), value: saved?.weight,                                       color: '#7C9DFF' },
    { icon: 'tshirt-crew-outline',   label: t('chipSize'),   value: (saved?.weight != null || kids) ? rec : null,        color: '#F2A33A' },
  ];

  return (
    <SafeAreaView style={done.safe}>
      {/* Fon glow */}
      <Animated.View style={[done.glowOuter, { opacity: glowAnim }]} />
      <Animated.View style={[done.glowInner, { opacity: glowAnim }]} />

      <View style={done.body}>
        {/* Avatar ring (3 rangli border) + ism initiali + sparkle ikonalar */}
        <View style={done.avatarArea}>
          {/* Aylanuvchan 3 rangli ring */}
          <Animated.View style={[done.ring, { transform: [{ rotate: ringDeg }] }]} />

          {/* Avatar */}
          <Animated.View
            style={[done.avatar, { opacity: avatarOpacity, transform: [{ scale: avatarScale }] }]}
          >
            <Text style={done.avatarLetter}>{initial}</Text>
          </Animated.View>

          {/* Sparkle ikonalar */}
          <View style={[done.spark, done.spark1]}>
            <MaterialCommunityIcons name="star-four-points" size={12} color="#F2A33A" />
          </View>
          <View style={[done.spark, done.spark2]}>
            <MaterialCommunityIcons name="star-four-points" size={8}  color="#19A7A1" />
          </View>
        </View>

        {/* Sarlavha va subtitle */}
        <Animated.View
          style={[done.textBlock, { opacity: textAnim, transform: [{ translateY: textY }] }]}
        >
          <Text style={done.title}>
            {firstName ? `${t('welcome')}, ${firstName}!` : `${t('welcome')}!`}
          </Text>
          <Text style={done.sub}>{t('regDoneSub')}</Text>
          {!nameSaved && (
            <View style={done.warnBanner}>
              <MaterialCommunityIcons name="alert-outline" size={14} color={authColors.danger} />
              <Text style={done.warnTxt}>{t('nameNotSupported')}</Text>
            </View>
          )}
        </Animated.View>

        {/* 4 ta chip: yosh/bo'y/vazn/o'lcham, har biri o'z ikonasi bilan */}
        <Animated.View
          style={[done.chips, { opacity: chipsAnim, transform: [{ translateY: chipsY }] }]}
        >
          {chips.map((c) => (
            <View key={c.label} style={done.chip}>
              <View style={[done.chipIcon, { backgroundColor: `${c.color}1A` }]}>
                <MaterialCommunityIcons name={c.icon} size={17} color={c.color} />
              </View>
              <Text style={[done.chipVal, { color: c.color }]}>{c.value ?? '—'}</Text>
              <Text style={done.chipLbl}>{c.label}</Text>
            </View>
          ))}
        </Animated.View>
      </View>

      {/* CTA tugma:
          - home-variant-outline ikona (chap)
          - matn (o'rta)
          - arrow-right ikona (o'ng)
          - IKONLAR RANGI: '#050818' (qora)
          - TUGMA: authColors.accent
      */}
      <Animated.View
        style={[done.footer, { opacity: btnAnim, transform: [{ translateY: btnY }] }]}
      >
        <Pressable
          onPress={onFinish}
          style={({ pressed }) => [done.cta, pressed && done.ctaPressed]}
        >
          <MaterialCommunityIcons name="home-variant-outline" size={22} color="#050818" />
          <Text style={done.ctaTxt}>{t('goHome')}</Text>
          <MaterialCommunityIcons name="arrow-right" size={20} color="#050818" />
        </Pressable>
      </Animated.View>
    </SafeAreaView>
  );
}

/* ═══════════════════════════════════════════════════════
   Uslublar — styles (themedStyles dan yaratilgan)
══════════════════════════════════════════════════════════ */
const styles = themedStyles(() => ({
  safe:   { flex: 1, backgroundColor: authColors.bg },
  flex:   { flex: 1 },
  scroll: { flexGrow: 1 },

  stepWrap: { paddingBottom: 16 },

  headBlock: {
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 4,
    alignItems: 'flex-start',
    gap: 10,
  },

  // Step 1 icon (sariq/oltin)
  stepIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: 'rgba(242,163,58,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(242,163,58,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  // Step 2 icon (firuza)
  stepIconTeal: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: 'rgba(25,167,161,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(25,167,161,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  // Step 3 icon (ko'k)
  stepIconBlue: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: 'rgba(93,124,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(93,124,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },

  stepTitle: {
    color: authColors.text,
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 29,
    letterSpacing: -0.3,
  },
  stepSub: {
    color: authColors.muted,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
  },

  // ── Gender fields ──────────────────────────────────
  fields:     { paddingHorizontal: 24, paddingTop: 20, gap: 14 },
  fieldLabel: { color: authColors.muted, fontFamily: fonts.bodyMedium, fontSize: 13, marginBottom: 6 },
  input: {
    height: 56,
    borderRadius: 14,
    backgroundColor: authColors.field,
    borderWidth: 1.5,
    borderColor: authColors.line,
    paddingHorizontal: 16,
    color: authColors.text,
    fontFamily: fonts.bodyMedium,
    fontSize: 17,
  },
  inputOn: { borderColor: authColors.accent },

  segment: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
    borderRadius: 14,
    backgroundColor: authColors.field,
  },
  segOpt: {
    flex: 1,
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  segOptOn: { backgroundColor: authColors.track, borderColor: authColors.accent },
  segTxt:   { color: authColors.muted,   fontFamily: fonts.bodySemi, fontSize: 14 },
  segTxtOn: { color: authColors.accent },

  // ── Age ────────────────────────────────────────────
  ageCard: {
    marginHorizontal: 24,
    marginTop: 24,
    padding: 24,
    borderRadius: 24,
    backgroundColor: authColors.field,
    alignItems: 'center',
    gap: 20,
    borderWidth: 1,
    borderColor: authColors.line,
  },
  ageRow:   { flexDirection: 'row', alignItems: 'center', gap: 24 },
  stepper:  {
    width: 54,
    height: 54,
    borderRadius: 16,
    backgroundColor: authColors.track,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperPressed: { opacity: 0.65 },
  ageValBox: { minWidth: 120, alignItems: 'center' },
  // SairaExtraCondensed_800ExtraBold — fonts.numeric
  ageNum:   { color: authColors.accent, fontFamily: fonts.numeric, fontSize: 80, lineHeight: 86 },
  ageUnit:  { color: authColors.muted, fontFamily: fonts.bodyMedium, fontSize: 15, marginTop: -4 },
  sliderRow: { alignSelf: 'stretch' },

  infoNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 24,
    marginTop: 14,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: authColors.tealSoft,
  },
  infoTxt: { flex: 1, color: authColors.tealText, fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },

  // ── Body ───────────────────────────────────────────
  bodyList: { paddingHorizontal: 20, paddingTop: 20, gap: 10 },
  metricCard: {
    borderRadius: 20,
    backgroundColor: authColors.field,
    borderWidth: 1,
    borderColor: authColors.line,
    padding: 16,
    gap: 12,
  },
  metricTop:   { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  metricLabel: { color: authColors.muted, fontFamily: fonts.bodyMedium, fontSize: 14 },
  metricValRow:{ flexDirection: 'row', alignItems: 'baseline' },
  metricVal:   { color: authColors.text, fontFamily: fonts.numeric, fontSize: 42 },
  metricUnit:  { color: authColors.muted, fontFamily: fonts.bodyMedium, fontSize: 15 },

  recCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 16,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(242,163,58,0.35)',
  },
  recBadge: {
    width: 60,
    height: 60,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: authColors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(242,163,58,0.08)',
  },
  recBadgeTxt: { color: authColors.accent, fontFamily: fonts.numeric, fontSize: 30 },
  recInfo:  { flex: 1 },
  recTitle: { color: authColors.text,  fontFamily: fonts.bodySemi,   fontSize: 15 },
  recNote:  { color: authColors.muted, fontFamily: fonts.body,        fontSize: 13, marginTop: 3 },

  footer: { paddingHorizontal: 24, paddingBottom: 16, paddingTop: 10, gap: 10 },
}));

/* ═══════════════════════════════════════════════════════
   Done screen uslublari
══════════════════════════════════════════════════════════ */
const done = themedStyles(() => ({
  safe: { flex: 1, backgroundColor: authColors.bg },

  // Fon glow
  glowOuter: {
    position: 'absolute',
    width: 400,
    height: 400,
    borderRadius: 200,
    top: '8%',
    alignSelf: 'center',
    backgroundColor: isLightTheme()
      ? 'rgba(229,138,12,0.04)'
      : 'rgba(13,21,76,0.85)',
  },
  glowInner: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    top: '16%',
    alignSelf: 'center',
    backgroundColor: isLightTheme()
      ? 'rgba(229,138,12,0.07)'
      : 'rgba(242,163,58,0.055)',
    shadowColor: '#F2A33A',
    shadowOpacity: 0.25,
    shadowRadius: 40,
    elevation: 6,
  },

  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    gap: 22,
  },

  // Avatar area
  avatarArea: {
    width: 136,
    height: 136,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // 3 rangli border ring (top: oltin, right: firuza, bottom: ko'k)
  ring: {
    position: 'absolute',
    width: 136,
    height: 136,
    borderRadius: 68,
    borderWidth: 3,
    borderColor: 'transparent',
    borderTopColor: '#F2A33A',
    borderRightColor: '#19A7A1',
    borderBottomColor: '#7C9DFF',
    borderLeftColor: 'transparent',
  },
  avatar: {
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: authColors.track,
    borderWidth: 2,
    borderColor: authColors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    color: authColors.accent,
    fontFamily: fonts.display,
    fontSize: 44,
    lineHeight: 50,
  },

  spark:  { position: 'absolute' },
  spark1: { top: 8,    right: 4 },
  spark2: { bottom: 10, left: 2 },

  textBlock: { alignItems: 'center', gap: 8 },
  title: {
    color: authColors.text,
    fontFamily: fonts.display,
    fontSize: 23,
    lineHeight: 28,
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  sub: {
    color: authColors.muted,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 280,
  },
  warnBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: authColors.dangerSoft,
    marginTop: 4,
  },
  warnTxt: { color: authColors.dangerText, fontFamily: fonts.body, fontSize: 12 },

  // 4 ta chip
  chips: { flexDirection: 'row', gap: 8, alignSelf: 'stretch' },
  chip: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderRadius: 18,
    backgroundColor: authColors.field,
    borderWidth: 1,
    borderColor: authColors.line,
  },
  chipIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 1,
  },
  chipVal: { fontFamily: fonts.numeric, fontSize: 22, lineHeight: 26 },
  chipLbl: { color: authColors.muted, fontFamily: fonts.bodyMedium, fontSize: 10, textAlign: 'center' },

  // CTA footer
  footer: { paddingHorizontal: 20, paddingBottom: 24, paddingTop: 8 },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 58,
    borderRadius: 18,
    backgroundColor: authColors.accent,
    shadowColor: authColors.accent,
    shadowOpacity: 0.3,
    shadowRadius: 14,
    elevation: 8,
  },
  ctaPressed: { opacity: 0.82, shadowOpacity: 0.1 },
  // Matn rangi: '#050818' (qora) — faqat shu rang
  ctaTxt: { color: '#050818', fontFamily: fonts.bodySemi, fontSize: 16 },
}));

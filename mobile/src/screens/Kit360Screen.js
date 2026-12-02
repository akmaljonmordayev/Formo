import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Modal, Pressable, Text, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { colors, radii, spacing, themedStyles } from '../constants/theme';
import { useTabBarSpace } from '../components/ui/BottomTabs';
import { Header, Screen, Segment, formatMoney } from '../components/ui/Common';
import Kit360Viewer from '../components/ui/Kit360Viewer';
import KitTypeStep from '../components/ui/kit360/KitTypeStep';
import { PrintStep, SizeStep } from '../components/ui/kit360/PrintSteps';
import ShortsNumberStep from '../components/ui/kit360/ShortsNumberStep';
import StepBar from '../components/ui/kit360/StepBar';
import { visibleSizes } from '../features/config';
import { KIT360_TEAMS, cleanPrintName, cleanPrintNumber, findKit360Team, kit360Team, kit360Variant } from '../features/kit360';
import { useClub, useClubs } from '../features/products';
import { useToast } from '../components/ui/Toast';
import { api } from '../services/api';
import { errorText } from '../utils/errors';

const SIZES = ['S', 'M', 'L', 'XL', 'XXL', '3XL'];
const STEP_TYPE = { id: 'type', label: 'tabType' };
const STEP_SIZE = { id: 'size', label: 'tabSize' };
const STEP_PRINT = { id: 'print', label: 'tabPrint' };

const sleeveOf = (kit) => (kit?.sleeve === 'LONG' ? 'LONG' : 'SHORT');

/**
 * Forma 360°: katalogda tanlangan jamoa formasi, bosqichma-bosqich:
 *   1) forma turi (jamoada ikkala tur bo'lsa);
 *   2) o'lcham (majburiy) — narx shu bosqich ichida ko'rinadi;
 *   3) ism/raqam (ixtiyoriy) — panel oldi, viewer orqada; ko'z ikonkasi orqali 360° modal.
 * Savatga qo'shilganda scale+fade animatsiya, so'ng CartScreen ochiladi.
 *
 * Props: t, initialTeam, initialSleeve ('SHORT' | 'LONG'), rules, cart, onBack, onOpenCart()
 */
export default function Kit360Screen({ t, initialTeam = null, initialSleeve = null, rules = {}, cart, onBack, onOpenCart }) {
  const tabSpace = useTabBarSpace();
  const [selectedId, setSelectedId] = useState(initialTeam || 'rm');
  const [side, setSide] = useState('back');
  const [step, setStep] = useState(1);
  const [sleevePick, setSleevePick] = useState(initialSleeve);
  const [name, setName] = useState('');
  const [number, setNumber] = useState('');
  const [shirtSize, setShirtSize] = useState(null);
  const [shortsOn, setShortsOn] = useState(false);
  const shortsTouched = useRef(false);
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);
  const [feedback, setFeedback] = useState(null);
  const [previewModal, setPreviewModal] = useState(false);

  // Savatga qo'shish animatsiyasi
  const cartAnim = useRef(new Animated.Value(1)).current;
  const cartOpacity = useRef(new Animated.Value(1)).current;

  const { clubs, isLoading: clubsLoading, refetch: refetchClubs } = useClubs();

  useEffect(() => {
    if (initialTeam && KIT360_TEAMS.some((tm) => tm.id === initialTeam)) {
      setSelectedId(initialTeam);
    }
  }, [initialTeam]);

  const teams = useMemo(() => {
    if (!clubs || !clubs.length) return KIT360_TEAMS;
    const ids = new Set(clubs.filter((c) => c.forms > 0).map((c) => c.kit360Id || kit360Team(c)).filter(Boolean));
    const list = KIT360_TEAMS.filter((tm) => ids.has(tm.id));
    return list.length ? list : KIT360_TEAMS;
  }, [clubs]);

  useEffect(() => {
    if (!teams.some((tm) => tm.id === selectedId)) setSelectedId(teams[0].id);
  }, [teams, selectedId]);

  const team = useMemo(() => findKit360Team(selectedId), [selectedId]);

  const prevTeam = useRef(team.id);
  useEffect(() => {
    if (prevTeam.current === team.id) return;
    prevTeam.current = team.id;
    setStep(1);
    setFeedback(null);
    setSleevePick(null);
  }, [team.id]);

  const matchedClub = useMemo(() => {
    if (!clubs || !clubs.length) return null;
    return clubs.find((c) => c.kit360Id === team.id) || clubs.find((c) => kit360Team(c) === team.id) || null;
  }, [clubs, team.id]);

  const { products: clubKits, isLoading: kitLoading } = useClub(matchedClub?.id);
  const kitsBySleeve = useMemo(
    () => ({
      SHORT: clubKits.find((k) => sleeveOf(k) === 'SHORT') || null,
      LONG: clubKits.find((k) => sleeveOf(k) === 'LONG') || null,
    }),
    [clubKits],
  );
  const hasChoice = Boolean(kitsBySleeve.SHORT && kitsBySleeve.LONG);
  const onlyKit = hasChoice ? null : kitsBySleeve.SHORT || kitsBySleeve.LONG || clubKits[0] || null;
  const sleeve = hasChoice ? sleevePick : sleeveOf(onlyKit);
  const long = sleeve === 'LONG';
  const matchedKit = hasChoice ? (sleeve && kitsBySleeve[sleeve]) || null : onlyKit;
  const kitId = matchedKit?.kitId ?? null;
  const kitPending = clubsLoading || (matchedClub && kitLoading);
  const variant = kit360Variant(team.id, sleeve || 'SHORT');

  const steps = useMemo(() => [...(hasChoice ? [STEP_TYPE] : []), STEP_SIZE, STEP_PRINT], [hasChoice]);
  const current = steps[Math.min(step, steps.length) - 1].id;

  const prevChoice = useRef(hasChoice);
  useEffect(() => {
    if (prevChoice.current === hasChoice) return;
    prevChoice.current = hasChoice;
    setStep(1);
  }, [hasChoice]);

  // Narx faqat o'lcham bosqichi panelida ko'rsatiladi (SizeStep ichida)
  const priceKit = matchedKit || clubKits[0];
  const pb = priceKit?.priceBreakdown || {};
  const sizeRow = (priceKit?.sizes || []).find((s) => typeof s === 'object' && s.size === shirtSize);
  const baseKitPrice = pb.shirt ?? priceKit?.price;
  const kitPrice = shirtSize
    ? (sizeRow?.price ?? (baseKitPrice != null ? baseKitPrice + (pb.shorts ?? 0) : null))
    : null;

  const [liveSizes, setLiveSizes] = useState(null);
  const [stockChecking, setStockChecking] = useState(false);
  const toast = useToast();

  const sizeOptions = useMemo(() => {
    const raw = (liveSizes && liveSizes.kitId === kitId ? liveSizes.sizes : null) || matchedKit?.sizes || SIZES;
    const sizeObjects = raw.map((s) =>
      typeof s === 'string' ? { size: s, available: true, soldOut: false } : { size: s.size, available: s.available !== false, soldOut: s.soldOut === true },
    );
    return visibleSizes(sizeObjects, rules)
      .filter((s) => s.available)
      .map(({ size, soldOut }) => ({ size, soldOut }));
  }, [matchedKit, rules, liveSizes, kitId]);

  useEffect(() => {
    if (shirtSize && !sizeOptions.some((s) => s.size === shirtSize && !s.soldOut)) setShirtSize(null);
  }, [sizeOptions, shirtSize]);

  const soldOutToast = (size) => toast.show(t('sizeSoldOutToast').replace('{size}', size), 'error', 4500, { big: true });

  const confirmStock = async () => {
    if (!kitId || !shirtSize) return true;
    setStockChecking(true);
    try {
      const fresh = await api.catalog.kit(kitId);
      if (Array.isArray(fresh?.sizes)) setLiveSizes({ kitId, sizes: fresh.sizes });
      const row = fresh?.sizes?.find((s) => s.size === shirtSize);
      if (row && (row.soldOut || row.available === false)) {
        soldOutToast(shirtSize);
        setShirtSize(null);
        return false;
      }
      return true;
    } catch {
      return true;
    } finally {
      setStockChecking(false);
    }
  };

  const maxNumber = rules.printNumberMax || 99;
  const printName = cleanPrintName(name, rules.printNameMaxLength || 30);
  const printNum = cleanPrintNumber(number, maxNumber);
  const shortsNum = printNum;
  const numberOnShorts = shortsOn && Boolean(shortsNum);

  useEffect(() => {
    if (shortsTouched.current) return;
    setShortsOn(Boolean(printNum));
  }, [printNum]);

  const touchShorts = (fn) => {
    shortsTouched.current = true;
    setFeedback(null);
    fn();
  };

  const paused = Boolean(rules && rules.acceptOrders === false);

  const goStep = (next) => {
    setFeedback(null);
    setStep(next);
    setSide('back');
  };

  const blocker = (id) => {
    if (id === 'type' && !sleeve) return t('kitStepType');
    if (id === 'size' && !shirtSize) return t(sizeOptions.length && sizeOptions.every((s) => s.soldOut) ? 'kitSoldOut' : 'kitStepSize');
    return null;
  };

  const onNext = async () => {
    if (stockChecking) return;
    const why = blocker(current);
    if (why) {
      setFeedback({ ok: false, text: why });
      return;
    }
    if (current === 'size' && !(await confirmStock())) return;
    goStep(step + 1);
  };

  const openStep = async (n) => {
    if (n <= step) return goStep(n);
    if (stockChecking) return undefined;
    const missing = steps.slice(0, n - 1).findIndex((s) => blocker(s.id));
    if (missing !== -1) {
      goStep(missing + 1);
      return setFeedback({ ok: false, text: blocker(steps[missing].id) });
    }
    const sizeAt = steps.findIndex((s) => s.id === 'size') + 1;
    if (step <= sizeAt && n > sizeAt && !(await confirmStock())) return goStep(sizeAt);
    return goStep(n);
  };

  const resetSelection = () => {
    setStep(1);
    setSide('back');
    shortsTouched.current = false;
    setShortsOn(Boolean(printNum));
  };

  // Savatga qo'shish: animatsiya (scale 1→1.12→1, opacity 1→0.6→1) so'ng CartScreen
  const addToCart = async () => {
    if (!cart || addingRef.current) return;
    const missing = steps.findIndex((s) => blocker(s.id));
    if (missing !== -1) {
      goStep(missing + 1);
      setFeedback({ ok: false, text: blocker(steps[missing].id) });
      return;
    }
    if (!kitId) {
      refetchClubs();
      setFeedback({ ok: false, text: t('noKits') });
      return;
    }
    addingRef.current = true;
    setAdding(true);
    setFeedback(null);

    // Tugma siqilish animatsiyasi
    Animated.sequence([
      Animated.parallel([
        Animated.spring(cartAnim, { toValue: 0.88, useNativeDriver: true, speed: 40, bounciness: 0 }),
        Animated.timing(cartOpacity, { toValue: 0.5, duration: 100, useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.spring(cartAnim, { toValue: 1.14, useNativeDriver: true, speed: 24, bounciness: 12 }),
        Animated.timing(cartOpacity, { toValue: 1, duration: 150, useNativeDriver: true }),
      ]),
      Animated.spring(cartAnim, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 6 }),
    ]).start();

    try {
      await cart.addItem({
        kitId,
        shirtSize,
        printName: printName.trim() || null,
        printNumber: printNum || null,
        withShorts: true,
        shortsSize: shirtSize,
        numberOnShorts,
        shortsNumber: numberOnShorts ? shortsNum : null,
      });
      resetSelection();
      onOpenCart?.();
    } catch (err) {
      setFeedback({ ok: false, text: errorText(err, t) });
    } finally {
      addingRef.current = false;
      setAdding(false);
    }
  };

  const stepTitles = { type: 'kitStepType', size: 'kitStepSize', print: 'kitStepPrint' };
  const summary = [
    hasChoice && sleeve ? t(long ? 'sleeveLong' : 'sleeveShort') : null,
    shirtSize,
    [printName.trim(), printNum].filter(Boolean).join(' '),
  ].filter(Boolean);
  const isLast = step >= steps.length;

  // Ko'z ikonkasi: print bosqichida DOIM ko'rinadi (ism/raqam bo'lmasa ham)
  const isPrintStep = current === 'print';

  return (
    <View style={styles.keyboardWrap}>
      <Screen
        contentStyle={styles.screenContent}
        footerStyle={{ bottom: tabSpace - 14, paddingBottom: 14 }}
        footer={
          <View style={styles.footerBar}>
            {/* Ko'z ikonkasi — print bosqichida doim ko'rinadi */}
            {isPrintStep ? (
              <Pressable
                onPress={() => setPreviewModal(true)}
                style={styles.eyeFooterButton}
                accessibilityRole="button"
                accessibilityLabel={t('kit360Preview') || 'Preview'}
                hitSlop={8}
              >
                <MaterialCommunityIcons name="eye-outline" size={22} color={colors.accent} />
              </Pressable>
            ) : null}
            {/* Bo'sh joy — tugmalar o'ngga suradi */}
            <View style={styles.footerSpacer} />
            {step > 1 ? (
              <Pressable onPress={() => goStep(step - 1)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel={t('back')}>
                <MaterialCommunityIcons name="chevron-left" size={30} color={colors.text} />
              </Pressable>
            ) : null}
            {!isLast ? (
              <Pressable
                onPress={onNext}
                disabled={Boolean(blocker(current)) || stockChecking}
                style={[styles.iconButton, styles.nextIcon, (Boolean(blocker(current)) || stockChecking) && styles.iconDisabled]}
                accessibilityRole="button"
                accessibilityLabel={t('nextStep')}
              >
                <MaterialCommunityIcons name={stockChecking ? 'loading' : 'chevron-right'} size={32} color={colors.primaryDark} />
              </Pressable>
            ) : (
              <Animated.View style={{ transform: [{ scale: cartAnim }], opacity: cartOpacity }}>
                <Pressable
                  disabled={paused || adding || (kitPending && !kitId)}
                  onPress={addToCart}
                  style={[styles.iconButton, styles.cartIcon, (paused || adding || (kitPending && !kitId)) && styles.iconDisabled]}
                  accessibilityRole="button"
                  accessibilityLabel={t('addToCart')}
                >
                  <MaterialCommunityIcons name={adding ? 'loading' : 'cart-plus'} size={26} color={colors.primaryDark} />
                </Pressable>
              </Animated.View>
            )}
          </View>
        }
      >
        <Header
          cart
          title={team.name}
          onBack={onBack}
        />

        {/*
          BARCHA bosqichlarda: viewer orqada (yashirin), panel oldida.
          Ko'rish uchun faqat ko'z ikonkasi → modal.
          Viewer va panel orasida: 6px margin (gap ko'rinmasin).
        */}
        <View style={styles.viewerBlock}>
          {/* Viewer — yashirin, panel ostida */}
          <View style={styles.previewBox} pointerEvents="none">
            <View style={styles.glow} />
            <Kit360Viewer
              t={t}
              team={team.id}
              variant={variant}
              name={printName}
              number={printNum}
              shortsNumber={numberOnShorts ? shortsNum : ''}
              view={side}
              onViewChange={setSide}
              height={240}
            />
          </View>

          {/* Panel — viewer ustiga, 6px gap */}
          <View style={styles.panelOverlay} pointerEvents="box-none">
            <View style={styles.panelBox}>
              <StepBar t={t} steps={steps} step={step} onPress={openStep} />

              <View style={styles.panelContent}>
                <View style={styles.panelHead}>
                  <Text style={styles.stepTitle}>{t(stepTitles[current])}</Text>
                </View>
                {paused || feedback ? (
                  <Text style={styles.feedback}>{paused ? (rules.pausedMessage || t('ordersPaused')) : feedback.text}</Text>
                ) : null}

                {current === 'type' ? (
                  <KitTypeStep
                    t={t}
                    team={team.id}
                    value={sleeve}
                    onChange={(next) => { setSleevePick(next); setFeedback(null); }}
                  />
                ) : current === 'size' ? (
                  <SizeStep
                    t={t}
                    sizes={sizeOptions}
                    value={shirtSize}
                    price={kitPrice == null ? null : formatMoney(kitPrice)}
                    onSoldOut={soldOutToast}
                    onChange={(size) => { setShirtSize(size); setFeedback(null); }}
                  />
                ) : current === 'print' ? (
                  <PrintStep
                    t={t}
                    name={name}
                    number={number}
                    onName={setName}
                    onNumber={setNumber}
                    onFocus={() => setSide('back')}
                    nameMaxLength={rules.printNameMaxLength || 30}
                  />
                ) : null}

                {current === 'print' ? (
                  <ShortsNumberStep
                    t={t}
                    pants={long}
                    enabled={shortsOn}
                    disabled={!printNum}
                    onToggle={(on) => touchShorts(() => setShortsOn(on))}
                    number={printNum}
                  />
                ) : null}

                {summary.length ? (
                  <View style={styles.summaryRow}>
                    {summary.map((s) => (
                      <View key={s} style={styles.summaryChip}>
                        <Text style={styles.summaryText} numberOfLines={1}>{s}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            </View>
          </View>
        </View>
      </Screen>

      {/* 360° to'liq ko'rinish modali */}
      <Modal visible={previewModal} transparent animationType="fade" onRequestClose={() => setPreviewModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalBox}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{team.name}</Text>
              <Pressable onPress={() => setPreviewModal(false)} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('cancel')}>
                <MaterialCommunityIcons name="close" size={24} color={colors.text} />
              </Pressable>
            </View>
            <Kit360Viewer
              t={t}
              team={team.id}
              variant={variant}
              name={printName}
              number={printNum}
              shortsNumber={numberOnShorts ? shortsNum : ''}
              view={side}
              onViewChange={setSide}
              height={380}
            />
            <View style={styles.modalSide}>
              <Segment
                options={[t('front'), t('rear')]}
                value={side === 'front' ? t('front') : side === 'back' ? t('rear') : null}
                onChange={(value) => setSide(value === t('front') ? 'front' : 'back')}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = themedStyles(() => ({
  keyboardWrap: { flex: 1, backgroundColor: colors.background },
  screenContent: { paddingBottom: 190, paddingHorizontal: 0 },

  // Viewer + overlay panel
  viewerBlock: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.xs,
  },
  // Viewer — panel ostida yashirinib turadi (barcha bosqichlarda)
  previewBox: {
    height: 220,
    borderRadius: radii.xl,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    opacity: 0,
  },
  glow: { position: 'absolute', width: 160, height: 160, borderRadius: 80, backgroundColor: 'rgba(235, 185, 78, 0.08)' },

  // Panel — viewer ustiga, 6px gap (viewer va panel orasida ko'rinmasin)
  panelOverlay: {
    marginTop: -214,
    paddingHorizontal: spacing.xs,
    zIndex: 10,
  },
  panelBox: {
    borderRadius: radii.xl,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: -2 },
    elevation: 8,
  },
  panelContent: { padding: spacing.md },
  panelHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: spacing.sm },
  stepTitle: { flex: 1, color: colors.text, fontSize: 16, fontWeight: '900' },

  footerBar: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },

  eyeFooterButton: {
    width: 58,
    height: 64,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1.5,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerSpacer: { flex: 1 },

  eyeButton: {
    width: 42,
    height: 42,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },

  summaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  summaryChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.round,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: '100%',
  },
  summaryText: { color: colors.textSecondary, fontSize: 11, fontWeight: '800' },

  iconButton: {
    width: 72,
    height: 64,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextIcon: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
    borderWidth: 2,
    shadowColor: colors.accent,
    shadowOpacity: 0.5,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 7,
  },
  cartIcon: {
    width: 86,
    height: 64,
    backgroundColor: colors.accent,
    borderColor: colors.accent,
    borderWidth: 2,
    shadowColor: colors.accent,
    shadowOpacity: 0.6,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 5 },
    elevation: 9,
  },
  iconDisabled: { opacity: 0.45 },

  feedback: { color: colors.danger, fontSize: 12, fontWeight: '800', marginBottom: spacing.sm },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  modalBox: {
    width: '100%',
    borderRadius: radii.xl,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    paddingBottom: spacing.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalTitle: { color: colors.text, fontSize: 17, fontWeight: '900' },
  modalSide: { alignSelf: 'center', marginTop: spacing.md },
}));

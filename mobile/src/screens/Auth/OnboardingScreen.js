import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Kit360Thumb from '../../components/ui/Kit360Thumb';
import { fonts } from '../../constants/theme';

const { width: W } = Dimensions.get('window');

const SLIDES = [
  {
    id: 0,
    titleKey: 'onb1Title',
    descKey: 'onb1Desc',
    glowColor: 'rgba(242,163,58,0.14)',
    accentColor: '#F2A33A',
  },
  {
    id: 1,
    titleKey: 'onb2Title',
    descKey: 'onb2Desc',
    glowColor: 'rgba(25,167,161,0.14)',
    accentColor: '#19A7A1',
  },
  {
    id: 2,
    titleKey: 'onb3Title',
    descKey: 'onb3Desc',
    glowColor: 'rgba(93,124,255,0.14)',
    accentColor: '#7C9DFF',
  },
];

/* ─── Slide 0: 3 ta forma, markaziysi float animatsiyada ── */
function HeroSlide0() {
  const float = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(float, {
          toValue: 1,
          duration: 2000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(float, {
          toValue: 0,
          duration: 2000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    ).start();
  }, [float]);

  const cy = float.interpolate({ inputRange: [0, 1], outputRange: [0, -12] });

  return (
    <View style={hero.row}>
      <View style={hero.sideLeft}>
        <Kit360Thumb team="ar" width={82} height={110} zoom={1.7} style={hero.kitSide} />
      </View>
      <View style={hero.sideRight}>
        <Kit360Thumb team="mu" width={82} height={110} zoom={1.7} style={hero.kitSide} />
      </View>
      <Animated.View style={[hero.center, { transform: [{ translateY: cy }] }]}>
        <Kit360Thumb team="rm" width={148} height={196} zoom={1.7} style={hero.kitCenter} />
      </Animated.View>
    </View>
  );
}

/* ─── Slide 1: 2 ta forma, o'ng tomon tilting animatsiyada ── */
function HeroSlide1() {
  const rot = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(rot, {
          toValue: 1,
          duration: 3000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(rot, {
          toValue: 0,
          duration: 3000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    ).start();
  }, [rot]);

  const tilt = rot.interpolate({ inputRange: [0, 1], outputRange: ['-3deg', '3deg'] });

  return (
    <View style={hero.row}>
      <View style={hero.sideLeftTall}>
        <Kit360Thumb team="psg" width={102} height={136} zoom={1.7} style={hero.kitSide} />
      </View>
      <Animated.View style={[hero.sideRightTall, { transform: [{ rotate: tilt }] }]}>
        <Kit360Thumb team="fcb" width={102} height={136} zoom={1.7} style={hero.kitSide} />
      </Animated.View>
    </View>
  );
}

/* ─── Slide 2: paket icon va forma — yetkazish sahifasi ── */
function HeroSlide2() {
  const bounce = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(bounce, {
          toValue: 1,
          duration: 600,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(bounce, {
          toValue: 0,
          duration: 600,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.delay(800),
      ]),
    ).start();
  }, [bounce]);

  const by = bounce.interpolate({ inputRange: [0, 1], outputRange: [0, -14] });

  return (
    <View style={hero.box}>
      <Animated.View style={[hero.pkg, { transform: [{ translateY: by }] }]}>
        <MaterialCommunityIcons name="package-variant-closed" size={48} color="#19A7A1" />
      </Animated.View>
      <Kit360Thumb team="es" width={130} height={172} zoom={1.7} style={hero.kitCenter} />
    </View>
  );
}

const HEROES = [
  <HeroSlide0 key={0} />,
  <HeroSlide1 key={1} />,
  <HeroSlide2 key={2} />,
];

/* ─── Asosiy komponent ──────────────────────────────────── */
export default function OnboardingScreen({ onFinish, t = (k) => k }) {
  const [idx, setIdx] = useState(0);

  const slideX = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(1)).current;
  const textY = useRef(new Animated.Value(0)).current;

  // Har bir dot uchun alohida Animated.Value (kenglik uchun)
  const dotWidths = useRef(
    SLIDES.map((_, i) => new Animated.Value(i === 0 ? 28 : 6)),
  ).current;

  const goTo = (next, dir = 1) => {
    if (next === idx) return;
    const prevIdx = idx;

    Animated.parallel([
      Animated.timing(slideX, {
        toValue: dir * -W * 0.3,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(textOpacity, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }),
      Animated.timing(textY, {
        toValue: dir * 10,
        duration: 160,
        useNativeDriver: true,
      }),
    ]).start(() => {
      slideX.setValue(dir * W * 0.3);
      setIdx(next);

      // Dot o'lchamlarini yangilash
      Animated.timing(dotWidths[next], {
        toValue: 28,
        duration: 200,
        useNativeDriver: false,
      }).start();
      Animated.timing(dotWidths[prevIdx], {
        toValue: 6,
        duration: 200,
        useNativeDriver: false,
      }).start();

      Animated.parallel([
        Animated.timing(slideX, {
          toValue: 0,
          duration: 260,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(textOpacity, {
          toValue: 1,
          duration: 240,
          useNativeDriver: true,
        }),
        Animated.timing(textY, {
          toValue: 0,
          duration: 240,
          useNativeDriver: true,
        }),
      ]).start();
    });
  };

  const handleNext = () => {
    if (idx < SLIDES.length - 1) {
      goTo(idx + 1, 1);
    } else {
      onFinish?.();
    }
  };

  // Swipe gesture — PanResponder
  const panRef = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderRelease: (_, g) => {
        if (g.dx < -40 && idx < SLIDES.length - 1) goTo(idx + 1, 1);
        else if (g.dx > 40 && idx > 0) goTo(idx - 1, -1);
      },
    }),
  ).current;

  const slide = SLIDES[idx];
  const isLast = idx === SLIDES.length - 1;

  return (
    <SafeAreaView style={s.safe}>

      {/* ── Top bar ── */}
      <View style={s.topBar}>
        {/* Logo badge */}
        <View style={s.logoBadge}>
          <Text style={s.logoF}>F</Text>
          <Text style={s.logoText}>FORMO</Text>
        </View>

        {/* Skip tugma */}
        <Pressable onPress={onFinish} style={s.skipBtn} hitSlop={10}>
          <Text style={s.skipTxt}>{t('onbSkip')}</Text>
          <MaterialCommunityIcons
            name="close"
            size={12}
            color="rgba(169,176,208,0.7)"
          />
        </Pressable>
      </View>

      {/* ── Hero karta ── */}
      <View style={s.card} {...panRef.panHandlers}>
        {/* Glow */}
        <View style={[s.glow, { backgroundColor: slide.glowColor }]} />

        {/* Animatsiyali kontent */}
        <Animated.View
          style={[s.heroInner, { transform: [{ translateX: slideX }] }]}
        >
          {HEROES[idx]}
        </Animated.View>

        {/* Dots — karta ichida pastda */}
        <View style={s.dots}>
          {SLIDES.map((_, i) => {
            const active = i === idx;
            return (
              <Pressable
                key={i}
                onPress={() => goTo(i, i > idx ? 1 : -1)}
                hitSlop={8}
              >
                <Animated.View
                  style={[
                    s.dot,
                    active ? s.dotActive : s.dotInactive,
                    { width: dotWidths[i] },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* ── Matn + CTA ── */}
      <View style={s.bottom}>
        <Animated.View
          style={{ opacity: textOpacity, transform: [{ translateY: textY }] }}
        >
          <Text style={s.title} numberOfLines={2}>
            {t(slide.titleKey)}
          </Text>
          <Text style={s.desc}>{t(slide.descKey)}</Text>
        </Animated.View>

        <Pressable
          onPress={handleNext}
          style={({ pressed }) => [s.btn, pressed && s.btnPressed]}
        >
          <Text style={s.btnTxt}>
            {isLast ? t('startShort') : t('onbNext')}
          </Text>
          {/* MaterialCommunityIcons icon — '#080C24' rangida ko'rinadigan */}
          <View style={s.btnArrow}>
            <MaterialCommunityIcons
              name={isLast ? 'check' : 'arrow-right'}
              size={18}
              color="#080C24"
            />
          </View>
        </Pressable>
      </View>

    </SafeAreaView>
  );
}

/* ─── Hero ichki uslublar ───────────────────────────────── */
const hero = StyleSheet.create({
  row: {
    width: '100%',
    height: 300,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  sideLeft: {
    position: 'absolute',
    top: 55,
    left: 18,
    opacity: 0.85,
    transform: [{ rotate: '-10deg' }],
  },
  sideRight: {
    position: 'absolute',
    top: 55,
    right: 18,
    opacity: 0.85,
    transform: [{ rotate: '10deg' }],
  },
  sideLeftTall: {
    position: 'absolute',
    top: 20,
    left: 18,
    opacity: 0.85,
  },
  sideRightTall: {
    position: 'absolute',
    top: 20,
    right: 18,
    opacity: 0.85,
  },
  center: {
    zIndex: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 20 },
    shadowOpacity: 0.45,
    shadowRadius: 22,
    elevation: 16,
  },
  kitSide: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  kitCenter: {
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  box: {
    alignItems: 'center',
    gap: 14,
  },
  pkg: {
    width: 78,
    height: 78,
    borderRadius: 22,
    backgroundColor: 'rgba(25,167,161,0.1)',
    borderWidth: 1.5,
    borderColor: 'rgba(25,167,161,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

/* ─── Asosiy uslublar ───────────────────────────────────── */
const s = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#050818',
  },

  /* ── Top bar ── */
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 6,
  },
  logoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(242,163,58,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(242,163,58,0.28)',
  },
  logoF: {
    fontSize: 15,
    fontWeight: '900',
    color: '#F2A33A',
    lineHeight: 18,
    fontFamily: fonts.display,
  },
  logoText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#F2A33A',
    letterSpacing: 2,
    fontFamily: fonts.display,
  },
  skipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(15,22,52,0.95)',
    borderWidth: 1,
    borderColor: 'rgba(243,245,249,0.1)',
  },
  skipTxt: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(169,176,208,0.9)',
    fontFamily: fonts.bodySemi,
  },

  /* ── Hero karta ── */
  card: {
    flex: 1,
    marginHorizontal: 12,
    marginTop: 8,
    borderRadius: 32,
    backgroundColor: '#0C1434',
    borderWidth: 1,
    borderColor: 'rgba(243,245,249,0.09)',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glow: {
    position: 'absolute',
    width: 320,
    height: 320,
    borderRadius: 160,
  },
  heroInner: {
    width: '100%',
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* ── Dots ── */
  dots: {
    position: 'absolute',
    bottom: 16,
    flexDirection: 'row',
    gap: 7,
    alignItems: 'center',
  },
  dot: {
    height: 5,
    borderRadius: 999,
  },
  dotActive: {
    backgroundColor: '#F2A33A',
    shadowColor: '#F2A33A',
    shadowOpacity: 0.5,
    shadowRadius: 4,
  },
  dotInactive: {
    backgroundColor: 'rgba(243,245,249,0.2)',
  },

  /* ── Bottom ── */
  bottom: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 24,
    gap: 14,
  },
  title: {
    fontSize: 25,
    lineHeight: 31,
    fontWeight: '900',
    color: '#F3F5F9',
    textAlign: 'center',
    letterSpacing: -0.4,
    fontFamily: fonts.display,
  },
  desc: {
    fontSize: 13,
    lineHeight: 20,
    color: 'rgba(169,176,208,0.9)',
    textAlign: 'center',
    marginTop: 6,
    paddingHorizontal: 8,
    fontFamily: fonts.body,
  },

  /* ── CTA tugma ── */
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    height: 56,
    borderRadius: 18,
    backgroundColor: '#F2A33A',
    shadowColor: '#F2A33A',
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 8,
    marginTop: 2,
  },
  btnPressed: {
    backgroundColor: '#D98B2A',
    shadowOpacity: 0.1,
    elevation: 2,
  },
  btnTxt: {
    fontSize: 15,
    fontWeight: '800',
    color: '#080C24',
    letterSpacing: 0.1,
    fontFamily: fonts.bodySemi,
  },
  btnArrow: {
    width: 28,
    height: 28,
    borderRadius: 999,
    backgroundColor: 'rgba(5,8,24,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

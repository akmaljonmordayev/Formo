import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { fonts } from '../../constants/theme';

export default function SplashScreen({ onFinish }) {
  const pulse1 = useRef(new Animated.Value(0.6)).current;
  const pulse2 = useRef(new Animated.Value(0.4)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.75)).current;
  const tagOpacity = useRef(new Animated.Value(0)).current;
  const tagY = useRef(new Animated.Value(12)).current;
  const barWidth = useRef(new Animated.Value(0)).current;
  const barGlow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Pulsing glow loop — ikkita halqa navbatma-navbat
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulse1, {
          toValue: 1,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse1, {
          toValue: 0.6,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    ).start();

    Animated.loop(
      Animated.sequence([
        Animated.delay(700),
        Animated.timing(pulse2, {
          toValue: 1,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse2, {
          toValue: 0.4,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    ).start();

    // Logo kiradi
    Animated.sequence([
      Animated.delay(100),
      Animated.parallel([
        Animated.spring(logoScale, {
          toValue: 1,
          tension: 70,
          friction: 7,
          useNativeDriver: true,
        }),
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 500,
          useNativeDriver: true,
        }),
      ]),
    ]).start(() => {
      // Tagline pastdan chiqadi
      Animated.parallel([
        Animated.timing(tagOpacity, {
          toValue: 1,
          duration: 400,
          useNativeDriver: true,
        }),
        Animated.timing(tagY, {
          toValue: 0,
          duration: 400,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(() => {
        // Progress bar to'ladi
        Animated.parallel([
          Animated.timing(barWidth, {
            toValue: 1,
            duration: 1300,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: false,
          }),
          Animated.timing(barGlow, {
            toValue: 1,
            duration: 400,
            useNativeDriver: true,
          }),
        ]).start(() => onFinish?.());
      });
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fillW = barWidth.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });

  return (
    <Pressable style={styles.root} onPress={onFinish}>
      {/* Glow halqalar */}
      <Animated.View style={[styles.glowRing1, { opacity: pulse1 }]} />
      <Animated.View style={[styles.glowRing2, { opacity: pulse2 }]} />

      {/* Logo bloki */}
      <Animated.View
        style={[
          styles.logoBlock,
          { opacity: logoOpacity, transform: [{ scale: logoScale }] },
        ]}
      >
        {/* Icon konteyner */}
        <View style={styles.iconOuter}>
          <View style={styles.iconInner}>
            {/* F harfi — Text komponenti */}
            <Text style={styles.logoLetter}>F</Text>
          </View>
        </View>

        {/* FORMO brand nomi */}
        <Text style={styles.brand}>FORMO</Text>
      </Animated.View>

      {/* Tagline */}
      <Animated.Text
        style={[
          styles.tagline,
          { opacity: tagOpacity, transform: [{ translateY: tagY }] },
        ]}
      >
        O'z formangni yarat
      </Animated.Text>

      {/* Progress bar */}
      <View style={styles.barArea}>
        <View style={styles.barTrack}>
          <Animated.View style={[styles.barFill, { width: fillW }]}>
            <Animated.View style={[styles.barShine, { opacity: barGlow }]} />
          </Animated.View>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#050818',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* ── Glow halqalar ───────────────────────────────────── */
  glowRing1: {
    position: 'absolute',
    width: 440,
    height: 440,
    borderRadius: 220,
    backgroundColor: 'rgba(10,20,72,0.9)',
    shadowColor: '#1D2F8C',
    shadowOpacity: 1,
    shadowRadius: 100,
    elevation: 0,
  },
  glowRing2: {
    position: 'absolute',
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(242,163,58,0.055)',
    shadowColor: '#F2A33A',
    shadowOpacity: 0.6,
    shadowRadius: 60,
    elevation: 0,
  },

  /* ── Logo bloki ──────────────────────────────────────── */
  logoBlock: {
    alignItems: 'center',
    gap: 18,
  },
  iconOuter: {
    width: 108,
    height: 108,
    borderRadius: 32,
    backgroundColor: 'rgba(242,163,58,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(242,163,58,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#F2A33A',
    shadowOpacity: 0.22,
    shadowRadius: 24,
    elevation: 12,
  },
  iconInner: {
    width: 84,
    height: 84,
    borderRadius: 24,
    backgroundColor: 'rgba(242,163,58,0.14)',
    borderWidth: 1.5,
    borderColor: 'rgba(242,163,58,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoLetter: {
    fontSize: 44,
    fontWeight: '900',
    color: '#F2A33A',
    letterSpacing: -1,
    fontFamily: fonts.display,
  },
  brand: {
    fontSize: 38,
    fontWeight: '900',
    color: '#F3F5F9',
    letterSpacing: 7,
    fontFamily: fonts.display,
  },

  /* ── Tagline ─────────────────────────────────────────── */
  tagline: {
    marginTop: 14,
    fontSize: 15,
    color: 'rgba(169,176,208,0.8)',
    letterSpacing: 0.4,
    fontFamily: fonts.body,
  },

  /* ── Progress bar ────────────────────────────────────── */
  barArea: {
    position: 'absolute',
    bottom: 56,
    alignItems: 'center',
  },
  barTrack: {
    width: 180,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(243,245,249,0.07)',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: '#F2A33A',
    overflow: 'hidden',
  },
  barShine: {
    position: 'absolute',
    right: 0,
    width: 32,
    height: '100%',
    backgroundColor: 'rgba(255,255,255,0.4)',
    borderRadius: 2,
  },
});

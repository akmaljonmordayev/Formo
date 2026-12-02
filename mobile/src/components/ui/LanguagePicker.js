import React, { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { colors, radii, spacing, themedStyles } from '../../constants/theme';
import { LANGUAGE_META, languageOptions } from '../../i18n';

/**
 * Ilova tili (profil sahifasida, ko'rinish almashtirgich ostida):
 * ixcham qator — joriy tilni ko'rsatadi; bosilganda pastdan chiroyli tanlov oynasi ochiladi.
 *
 * Props: t, language, setLanguage
 */
export default function LanguagePicker({ t, language, setLanguage }) {
  const [open, setOpen] = useState(false);
  const current = LANGUAGE_META[language] || LANGUAGE_META.uz;

  const choose = (code) => {
    setLanguage(code);
    setOpen(false);
  };

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${t('language')}: ${current.name}`}
        style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}
      >
        <View style={styles.icon}>
          <MaterialCommunityIcons name="translate" size={20} color={colors.accent} />
        </View>
        <Text style={styles.title}>{t('language')}</Text>
        <View style={styles.currentPill}>
          <Text style={styles.currentFlag}>{current.flag}</Text>
          <Text style={styles.currentName} numberOfLines={1}>{current.name}</Text>
        </View>
        <MaterialCommunityIcons name="chevron-right" size={20} color={colors.muted} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <View style={styles.handle} />
            <View style={styles.sheetHead}>
              <View style={styles.icon}>
                <MaterialCommunityIcons name="translate" size={20} color={colors.accent} />
              </View>
              <Text style={styles.sheetTitle}>{t('chooseLanguage')}</Text>
              <Pressable
                onPress={() => setOpen(false)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={t('cancel')}
                style={styles.closeBtn}
              >
                <MaterialCommunityIcons name="close" size={20} color={colors.muted} />
              </Pressable>
            </View>

            <View style={styles.list} accessibilityRole="radiogroup">
              {languageOptions.map((option) => {
                const on = option.code === language;
                const meta = LANGUAGE_META[option.code] || { badge: option.code.toUpperCase(), flag: '', name: option.label, hint: '' };
                return (
                  <Pressable
                    key={option.code}
                    onPress={() => choose(option.code)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={option.label}
                    style={({ pressed }) => [styles.option, on && styles.optionOn, pressed && styles.pressed]}
                  >
                    <View style={[styles.badge, on && styles.badgeOn]}>
                      <Text style={styles.flag}>{meta.flag}</Text>
                      <Text style={[styles.badgeCode, on && styles.badgeCodeOn]}>{meta.badge}</Text>
                    </View>
                    <View style={styles.optionBody}>
                      <Text style={[styles.optionName, on && styles.optionNameOn]} numberOfLines={1}>{meta.name}</Text>
                      {meta.hint ? <Text style={styles.optionHint} numberOfLines={1}>{meta.hint}</Text> : null}
                    </View>
                    <View style={[styles.radio, on && styles.radioOn]}>
                      {on ? <MaterialCommunityIcons name="check" size={14} color={colors.primaryDark} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = themedStyles(() => ({
  pressed: { opacity: 0.85 },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentGlow,
  },
  title: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '800' },
  currentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
  },
  currentFlag: { fontSize: 13 },
  currentName: { color: colors.textSecondary, fontSize: 12, fontWeight: '700', maxWidth: 96 },

  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(4, 6, 20, 0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderTopWidth: 1,
    borderColor: colors.borderLight,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderLight,
    alignSelf: 'center',
    marginBottom: spacing.lg,
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  sheetTitle: { flex: 1, color: colors.text, fontSize: 17, fontWeight: '800' },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { gap: spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  optionOn: {
    borderColor: colors.accent,
    backgroundColor: colors.accentGlow,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.chip,
    borderWidth: 1,
    borderColor: colors.border,
  },
  badgeOn: {
    backgroundColor: colors.surface,
    borderColor: colors.accent,
  },
  flag: { fontSize: 14 },
  badgeCode: { color: colors.textSecondary, fontSize: 11, fontWeight: '900', letterSpacing: 0.4 },
  badgeCodeOn: { color: colors.accent },
  optionBody: { flex: 1, gap: 1 },
  optionName: { color: colors.text, fontSize: 14, fontWeight: '700' },
  optionNameOn: { color: colors.accent, fontWeight: '800' },
  optionHint: { color: colors.muted, fontSize: 11 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
}));

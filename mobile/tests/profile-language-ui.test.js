const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const React = require('react');
const { mount, textOf } = require('./setup/render');

const src = (p) => path.join(__dirname, '..', 'src', p);
const { LANGUAGE_META, useTranslation } = require(src('i18n/index.js'));
const { ThemeProvider } = require(src('contexts/ThemeContext.js'));
const LanguagePicker = require(src('components/ui/LanguagePicker.js')).default;
const ThemeToggle = require(src('components/ui/ThemeToggle.js')).default;
const LanguageSelectScreen = require(src('screens/Auth/LanguageSelectScreen.js')).default;
const ProfileScreen = require(src('screens/ProfileScreen.js')).default;

const user = {
  id: 1,
  phone: '+998901234567',
  fullName: 'Otabek Karimov',
  gender: 'MALE',
  age: 24,
  height: 178,
  weight: 74,
  createdAt: '2026-10-01T10:00:00Z',
};

describe('Profil sahifasi va til tanlash UI testlari', () => {
  it('ProfileScreen: menyu qatorlari ostidagi ortiqcha izohlar (sub) olib tashlangan', async () => {
    function Harness() {
      const { t } = useTranslation('uz');
      return React.createElement(
        ThemeProvider,
        null,
        React.createElement(ProfileScreen, {
          t,
          language: 'uz',
          setLanguage: () => {},
          auth: { user, updateUser: async () => {}, logout: async () => {} },
          onOrders: () => {},
          onAddresses: () => {},
          onSupport: () => {},
          onAccount: () => {},
        }),
      );
    }

    const app = mount(() => React.createElement(Harness));
    await app.flush();
    const { t } = (() => {
      let captured;
      const Probe = () => { captured = useTranslation('uz').t; return null; };
      mount(() => React.createElement(Probe));
      return { t: captured };
    })();

    const text = app.allText();
    assert.match(text, /Otabek Karimov/);
    assert.match(text, /24/);
    assert.match(text, /178/);
    assert.match(text, /74/);
    // Sarlavhalar bor
    assert.ok(text.includes(t('personalData')));
    assert.ok(text.includes(t('addresses')));
    assert.ok(text.includes(t('myOrders')));
    assert.ok(text.includes(t('supportChat')));
    assert.ok(text.includes(t('accountSettings')));
    // Qatorlar ostidagi izohlar yo'q
    for (const removed of [
      t('personalDataSub'),
      t('supportChatSub'),
      t('accountSettingsSub'),
      t('addressesSaved'),
      t('addressesEmpty'),
      t('themeToggleSub'),
    ]) {
      assert.equal(text.includes(removed), false, `kutilmagan izoh topildi: ${removed}`);
    }
    app.unmount();
  });

  it('ProfileScreen: tugmalar navigatsiyasi va "Profil ma’lumotlarim" modali validatsiyasi', async () => {
    const navCalls = [];
    const updatedPayloads = [];
    function Harness() {
      const { t } = useTranslation('uz');
      return React.createElement(
        ThemeProvider,
        null,
        React.createElement(ProfileScreen, {
          t,
          language: 'uz',
          setLanguage: () => {},
          auth: { user, updateUser: async (p) => updatedPayloads.push(p), logout: async () => navCalls.push('logout') },
          onOrders: () => navCalls.push('orders'),
          onAddresses: () => navCalls.push('addresses'),
          onSupport: () => navCalls.push('support'),
          onAccount: () => navCalls.push('account'),
        }),
      );
    }

    const app = mount(() => React.createElement(Harness));
    await app.flush();

    const pressRow = async (label) => {
      const btn = app.findAll('Pressable', (n) => JSON.stringify(n.children).includes(label))[0];
      assert.ok(btn, `topilmadi: ${label}`);
      btn.props.onPress();
      await app.flush();
    };

    await pressRow('Manzillarim');
    await pressRow('Buyurtmalarim');
    await pressRow('Yordam chati');
    await pressRow('Hisob sozlamalari');
    assert.deepEqual(navCalls, ['addresses', 'orders', 'support', 'account']);

    // Profil tahrirlash modali ochiladi va noto'g'ri yoshni rad etadi
    await pressRow('Profil ma’lumotlarim');
    assert.ok(app.allText().includes('Profilni tahrirlash'));
    const ageInput = app.findAll('TextInput', (n) => n.props.placeholder === '25')[0];
    ageInput.props.onChangeText('2'); // min = 3
    await app.flush();
    const saveBtn = app.findAll('Pressable', (n) => JSON.stringify(n.children).includes('Saqlash'))[0];
    saveBtn.props.onPress();
    await app.flush();
    assert.ok(app.allText().includes('Noto‘g‘ri qiymat'));
    assert.equal(updatedPayloads.length, 0);

    // To'g'ri qiymat saqlanadi
    app.findAll('TextInput', (n) => n.props.placeholder === '25')[0].props.onChangeText('27');
    await app.flush();
    app.findAll('Pressable', (n) => JSON.stringify(n.children).includes('Saqlash'))[0].props.onPress();
    await app.flush();
    assert.deepEqual(updatedPayloads, [{ gender: 'MALE', age: 27, height: 178, weight: 74 }]);
    app.unmount();
  });

  it('ThemeToggle: qorong‘i/yorug‘ ko‘rinishni izohsiz almashtiradi', async () => {
    function Harness() {
      const { t } = useTranslation('uz');
      return React.createElement(ThemeProvider, null, React.createElement(ThemeToggle, { t }));
    }
    const app = mount(() => React.createElement(Harness));
    await app.flush();
    assert.ok(app.allText().includes('Qorong‘i'));
    assert.equal(app.allText().includes('Ilova ko‘rinishini almashtirish'), false);

    app.findAll('Pressable')[0].props.onPress();
    await app.flush();
    assert.ok(app.allText().includes('Yorug‘'));
    app.unmount();
  });

  it('LanguagePicker: ixcham tugma, modal ochiladi va barcha 5 tilni tanlab yopadi', async () => {
    const selected = [];
    function Harness() {
      const [lang, setLang] = React.useState('uz');
      const { t } = useTranslation(lang);
      return React.createElement(
        ThemeProvider,
        null,
        React.createElement(LanguagePicker, {
          t,
          language: lang,
          setLanguage: (code) => {
            selected.push(code);
            setLang(code);
          },
        }),
      );
    }

    const app = mount(() => React.createElement(Harness));
    await app.flush();
    // Dastlab modal yopiq — faqat joriy til ko'rinadi
    assert.ok(app.allText().includes('Ilova tili'));
    assert.ok(app.allText().includes(LANGUAGE_META.uz.name));
    assert.equal(app.findAll('Pressable', (n) => n.props.accessibilityRole === 'radio').length, 0);

    // Bosilganda modal ochiladi
    app.findAll('Pressable', (n) => n.props.accessibilityRole === 'button')[0].props.onPress();
    await app.flush();
    const radios = app.findAll('Pressable', (n) => n.props.accessibilityRole === 'radio');
    assert.equal(radios.length, 5);
    assert.ok(app.allText().includes(LANGUAGE_META.uzc.hint));
    assert.ok(app.allText().includes(LANGUAGE_META.ru.name));

    // Rus tilini tanlash
    const ruBtn = radios.find((r) => r.props.accessibilityLabel === 'Русский');
    ruBtn.props.onPress();
    await app.flush();
    assert.deepEqual(selected, ['ru']);
    assert.equal(app.findAll('Pressable', (n) => n.props.accessibilityRole === 'radio').length, 0);
    assert.ok(app.allText().includes('Язык приложения'));
    assert.ok(app.allText().includes(LANGUAGE_META.ru.name));
    app.unmount();
  });

  it('LanguageSelectScreen: til tanlanganda sarlavha va tugma jonli yangilanadi', async () => {
    const done = [];
    const app = mount(() => React.createElement(LanguageSelectScreen, { initial: 'uz', onDone: (c) => done.push(c) }));
    await app.flush();

    assert.ok(app.allText().includes('Tilni tanlang'));
    assert.ok(app.allText().includes('Davom etish'));

    const radios = app.findAll('Pressable', (n) => n.props.accessibilityRole === 'radio');
    assert.equal(radios.length, 5);
    radios.find((r) => r.props.accessibilityLabel === 'English').props.onPress();
    await app.flush();

    assert.ok(app.allText().includes('Choose your language'));
    assert.ok(app.allText().includes('Continue'));

    const cta = app.findAll('Pressable', (n) => n.props.accessibilityRole === 'button')[0];
    assert.equal(textOf(app.findAll('RNText', (n) => textOf(n) === 'Continue')[0]), 'Continue');
    cta.props.onPress();
    assert.deepEqual(done, ['en']);
    app.unmount();
  });
});

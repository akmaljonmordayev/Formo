import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, PanResponder, Platform, View } from 'react-native';
import { BottomTabs } from '../components/ui/BottomTabs';
import { CartContext } from '../components/ui/CartButton';
import { colors, themedStyles } from '../constants/theme';
import OtpLoginScreen from '../screens/Auth/OtpLoginScreen';
import CompleteProfileScreen from '../screens/Login/CompleteProfileScreen';
import AccountScreen from '../screens/AccountScreen';
import AddressesScreen from '../screens/AddressesScreen';
import CartScreen from '../screens/CartScreen';
import Kit360Screen from '../screens/Kit360Screen';
import CheckoutScreen from '../screens/CheckoutScreen';
import HomeScreen from '../screens/HomeScreen';
import KitCatalogScreen from '../screens/KitCatalogScreen';
import LocationPickerScreen from '../screens/LocationPickerScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import OrderDetailScreen from '../screens/OrderDetailScreen';
import OrdersScreen from '../screens/OrdersScreen';
import ProductScreen from '../screens/ProductScreen';
import ProfileScreen from '../screens/ProfileScreen';
import StudioScreen from '../screens/StudioScreen';
import SupportChatScreen from '../screens/SupportChatScreen';
import WalletScreen from '../screens/WalletScreen';
import useAppConfig from '../features/config';
import useCart from '../features/cart';
import { kit360Team } from '../features/kit360';
import { useFavoriteKits } from '../features/products/kits';
import { clearCache } from '../utils/memCache';
import * as storage from '../utils/storage';
import { profileGaps } from '../utils/userName';


/**
 * AppNavigator
 *
 * Props:
 *   store  — useAppStore() object
 *   t      — translation function
 *   auth   — useAuth() object { isLoading, isAuthenticated, login, register, logout, user, error }
 *   push   — usePushNotifications() { openOrderId, consumeOrder } — bildirishnoma bosilsa buyurtma ochiladi
 */
export default function AppNavigator({ store, t, auth, push }) {
  // ─── Main app routes ─────────────────────────────────────────────────────────
  const [route, setRoute] = useState('home');
  // Silliq tranzitsiya: route o'zgarganda opacity 0 → 1 (fade-in).
  const fadeAnim = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    fadeAnim.setValue(0);
    Animated.timing(fadeAnim, { toValue: 1, duration: 180, useNativeDriver: true }).start();
  }, [route]); // eslint-disable-line react-hooks/exhaustive-deps

  const navigate = useCallback((next) => setRoute(next), []);
  // navigateTab keyinroq e'lon qilinadi (setStudioKit ga muhtoj)
  // Klub sahifasi: { clubId, kitId? }; studiyadagi forma; ochilgan buyurtma
  const [selectedClub, setSelectedClub] = useState(null);
  const [studioKit, setStudioKit] = useState(null);
  const [orderId, setOrderId] = useState(null);
  const [orderFrom, setOrderFrom] = useState('orders');
  const [notifFrom, setNotifFrom] = useState('home');
  const [walletFrom, setWalletFrom] = useState('profile');
  // Forma 360° ko'ruvchisi: qaysi jamoa va qaysi ekrandan ochilgani (orqaga qaytish)
  const [kit360TeamId, setKit360TeamId] = useState(null);
  const [kit360From, setKit360From] = useState('studio');
  // Katalogda bosilgan forma turi (LONG — qishki / SHORT — yozgi) — Forma 360° 1-bosqichida oldindan tanlanadi
  const [kit360Sleeve, setKit360Sleeve] = useState(null);

  // ─── Cart origin (to return where the user came from) ────────────────────────
  const [cartFrom, setCartFrom] = useState('home');

  // ─── Xaritada manzil tanlash: tahrirlanayotgan manzil va qaytish joyi ─────────
  const [pickerAddress, setPickerAddress] = useState(null);
  const [pickerFrom, setPickerFrom] = useState('addresses');
  const [addressesKey, setAddressesKey] = useState(0);
  const [checkoutAddressId, setCheckoutAddressId] = useState(null);

  // ─── Profile completion survey (shown once for users missing measurements) ───
  // Skip-bayrog'i foydalanuvchi id'siga bog'langan: shu foydalanuvchi uchun
  // o'qilmaguncha `null` (noma'lum) — eski qiymat yangi hisobga o'tib ketmaydi.
  const userId = auth.user?.id;

  // Server savati — barcha ekranlar uchun bitta (faqat kirgan foydalanuvchi)
  const cart = useCart(auth.isAuthenticated);
  // Yoqtirilgan formalar (yurakcha) — bosh sahifa va Studio bitta holatni ko'radi
  const favorites = useFavoriteKits(auth.isAuthenticated, auth.user?.id);
  // GET /api/app/config — buyurtma qoidalari va aloqa (Superadmin sozlamalari)
  const config = useAppConfig();
  const { refresh: refreshConfig } = config;
  const [skipState, setSkipState] = useState({ userId: null, skip: true });
  const profileSkip = skipState.userId === userId ? skipState.skip : null;
  // Ro'yxatdan o'tish qadamlari ochilgach, "Xush kelibsiz" ekranigacha ochiq
  // qoladi — saqlash o'lchovlarni to'ldirgani uchun `profileMissing` false
  // bo'lsa ham asosiy ilovaga muddatidan oldin o'tib ketmaymiz.
  const [surveyOpen, setSurveyOpen] = useState(false);
  // Ism (server joy egasi "Yangi mijoz" bo'lsa), jins yoki yosh bo'sh — skip-bayrog'idan qat'i nazar
  const gaps = profileGaps(auth.user);
  const requiredMissing = gaps.required;
  const profileMissing = gaps.required || gaps.optional;
  const needsSurvey = auth.isAuthenticated && (requiredMissing || (profileMissing && profileSkip === false));

  useEffect(() => {
    if (needsSurvey) setSurveyOpen(true);
  }, [needsSurvey]);

  // Boshqa hisobga o'tilsa (yoki chiqilsa) — oldingi foydalanuvchining keshlangan ma'lumoti ko'rinmasin
  const cacheOwner = useRef(userId);
  if (cacheOwner.current !== userId) {
    cacheOwner.current = userId;
    clearCache();
  }

  // Ekran holati ham: sessiya tugab boshqa mijoz kirsa, oldingisining buyurtmasi/manzili ochilib qolmasin
  const navOwner = useRef(userId);
  useEffect(() => {
    if (navOwner.current === userId) return;
    navOwner.current = userId;
    setRoute('home');
    setSelectedClub(null);
    setStudioKit(null);
    setOrderId(null);
    setKit360TeamId(null);
    setKit360Sleeve(null);
    setKit360From('studio');
    setPickerAddress(null);
    setCheckoutAddressId(null);
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    if (!userId) {
      setSurveyOpen(false);
      return undefined;
    }
    storage.getItem(`formo_profile_skip_${userId}`).then((value) => {
      if (!cancelled) setSkipState({ userId, skip: value === '1' });
    });
    return () => { cancelled = true; };
  }, [userId]);

  // Buyurtma beriladigan ekranlarga kirganda qoidalarni yangilaymiz
  useEffect(() => {
    if (['studio', 'cart', 'checkout'].includes(route)) refreshConfig();
  }, [route, refreshConfig]);

  // Tab/bosh sahifadan Studio'ga — Forma 360° katalogi
  const navigateTab = (next) => {
    const target = next === 'catalog' || next === 'kit360' ? 'studio' : next;
    if (target === 'studio') setStudioKit(null);
    setRoute(target);
  };

  const openCart = (from) => {
    setCartFrom(from);
    setRoute('cart');
  };
  const openKit360 = (teamId, sleeve = null) => {
    setKit360TeamId(teamId || null);
    setKit360Sleeve(sleeve);
    setKit360From(route === 'kit360' ? kit360From : route);
    setRoute('kit360');
  };
  const openClub = (club, kitId) => {
    const tId = club?.kit360Id || (club && kit360Team(club));
    if (tId) {
      openKit360(tId);
      return;
    }
    setSelectedClub({ clubId: club.id, kitId });
    setRoute('product');
  };
  // Katalog/bosh sahifadagi forma kartasi: Forma 360° jamoasi bo'lsa — 360° ko'ruvchi, aks holda klub sahifasi
  const openKit = (kit) => {
    if (kit.kit360Id) openKit360(kit.kit360Id, kit.sleeve || null);
    else if (kit.clubId) openClub({ id: kit.clubId, name: kit.name }, kit.kitId);
  };
  const openOrder = (id, from = route) => {
    setOrderId(id);
    setOrderFrom(from === 'order' ? 'orders' : from);
    setRoute('order');
  };
  const openPicker = (address, from) => {
    setPickerAddress(address);
    setPickerFrom(from);
    setRoute('locationPicker');
  };
  const openWallet = (from) => {
    setWalletFrom(from);
    setRoute('wallet');
  };
  const openNotifications = (from) => {
    setNotifFrom(from);
    setRoute('notifications');
  };

  // Push bildirishnoma bosildi ("Buyurtmangiz yetkazildi — qabul qildingizmi?") — o'sha buyurtma ochiladi
  const pushOrderId = push?.openOrderId;
  const consumePushOrder = push?.consumeOrder;
  const appReady = auth.isAuthenticated && !needsSurvey && !surveyOpen;
  useEffect(() => {
    if (!pushOrderId || !appReady) return;
    setOrderId(pushOrderId);
    setOrderFrom('orders');
    setRoute('order');
    consumePushOrder?.();
  }, [pushOrderId, appReady, consumePushOrder]);

  // ─── Android hardware back: one centralized listener for the whole custom stack ──
  // A screen can intercept back itself (e.g. block it while a save request is in
  // flight) by setting `backInterceptRef.current` to a `() => boolean` — returning
  // true consumes the press, false/undefined falls through to the stack pop below.
  const backInterceptRef = useRef(null);
  const setBackIntercept = useCallback((fn) => {
    backInterceptRef.current = fn || null;
  }, []);
  // Stored in a ref and reassigned every render so the single, stable
  // BackHandler subscription (added once below) always runs against the
  // latest route/closures without having to re-subscribe on every change.
  const handleBackRef = useRef(() => false);
  handleBackRef.current = () => {
    // Pre-auth (OtpLoginScreen) and the profile-completion survey are shown
    // outside this route stack and already manage their own hardware back
    // handling (wizard steps) — defer to them / the OS entirely.
    if (auth.isLoading || !auth.isAuthenticated || needsSurvey || surveyOpen) return false;

    if (backInterceptRef.current) {
      const handled = backInterceptRef.current();
      if (handled) return true;
    }

    if (route === 'home') return false; // at the root — let the OS exit the app

    if (route === 'kit360' || route === 'catalog') { navigate(kit360From); return true; }
    if (route === 'studio' && studioKit) { navigateTab('studio'); return true; }
    if (route === 'cart') { navigate(cartFrom); return true; }
    if (route === 'checkout') { navigate('cart'); return true; }
    if (route === 'order') { navigate(orderFrom); return true; }
    if (route === 'notifications') { navigate(notifFrom); return true; }
    if (route === 'wallet') { navigate(walletFrom); return true; }
    if (route === 'addresses') { navigate('profile'); return true; }
    if (route === 'account') { navigate('profile'); return true; }
    if (route === 'locationPicker') { navigate(pickerFrom); return true; }
    if (route === 'support') { navigate('profile'); return true; }
    if (route === 'product') { navigateTab('studio'); return true; }

    // Any other screen (studio/orders/profile tab roots) — back to the home tab
    navigateTab('home');
    return true;
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => handleBackRef.current());
    return () => sub.remove();
  }, []);

  // ─── iOS: ekranning chap chetidan o'ngga surish = orqaga (iPhone'da apparat "orqaga" tugmasi yo'q) ──
  // Tab ildizlarida (bosh sahifa, katalog, buyurtmalar, profil) va xaritada (surish xaritani suradi) o'chiq.
  const swipeBackEnabledRef = useRef(false);
  swipeBackEnabledRef.current =
    Platform.OS === 'ios' &&
    !['home', 'orders', 'profile', 'locationPicker'].includes(route) &&
    !(route === 'studio' && !studioKit);
  const edgeSwipe = useRef(
    PanResponder.create({
      // Faqat chap chetdan (24 px) boshlangan, asosan gorizontal harakat — oddiy teginish va skroll tegilmaydi
      onMoveShouldSetPanResponderCapture: (_e, g) =>
        swipeBackEnabledRef.current && g.x0 <= 24 && g.dx > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
      onPanResponderRelease: (_e, g) => {
        if (g.dx > 70 || g.vx > 0.5) handleBackRef.current();
      },
      onPanResponderTerminationRequest: () => false,
    }),
  ).current;

  // Sarlavhalardagi savat va bildirishnoma tugmalari (Header cart) — savat soni va qaysi ekrandan ochilgani.
  // Bildirishnoma qo'ng'irog'i faqat bosh sahifada emas — savatli hamma sarlavhada (katalog, buyurtmalar, profil, studiya)
  const cartValue = useMemo(
    () => ({
      count: cart.count,
      open: () => openCart(route === 'cart' ? cartFrom : route),
      // Muharrirda (Forma 360°, studiya dizayni) qo'ng'iroq yo'q: o'tish ekranni yopib, kiritilgan dizaynni yo'qotardi
      openNotifications: route === 'kit360' || (route === 'studio' && studioKit) ? null : () => openNotifications(route),
      t,
    }),
    [cart.count, route, cartFrom, studioKit, t], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // ─── 1. Sessiya tiklanguncha — ustida BrandSplash (App.js) turadi ─────────────
  // Bayroq o'qilguncha (bir lahza) — profili to'liq bo'lmaganga asosiy ekran miltillamasin
  if (auth.isLoading || (auth.isAuthenticated && !requiredMissing && profileMissing && profileSkip === null)) {
    return <View style={styles.loadingContainer} />;
  }

  // ─── 2. Auth wall — faqat telefon + Telegram bot kodi (parol/SMS yo'q) ────────
  if (!auth.isAuthenticated) {
    // Successful login/register: auth.isAuthenticated flips → navigator re-renders
    return <OtpLoginScreen auth={auth} t={t} language={store.language} />;
  }

  // ─── 2b. Ro'yxatdan o'tish qadamlari (o'lchovlari bo'sh foydalanuvchiga bir marta) ─
  if (needsSurvey || surveyOpen) {
    const closeSurvey = () => {
      setSurveyOpen(false);
      setSkipState({ userId, skip: true });
      if (userId) storage.setItem(`formo_profile_skip_${userId}`, '1');
      setRoute('home');
    };
    return <CompleteProfileScreen auth={auth} t={t} onSkip={closeSurvey} onFinish={closeSurvey} />;
  }

  // ─── 3. Main app ─────────────────────────────────────────────────────────────
  const content =
    route === 'home' ? (
      <HomeScreen
        t={t}
        onNavigate={navigateTab}
        onOrder={(id) => openOrder(id, 'home')}
        onOpenKit={openKit}
        favorites={favorites}
        rules={config.rules}
        auth={auth}
      />
    ) : route === 'kit360' || route === 'catalog' ? (
      <Kit360Screen
        t={t}
        key={`${kit360TeamId || ''}:${kit360Sleeve || ''}`}
        initialTeam={kit360TeamId}
        initialSleeve={kit360Sleeve}
        rules={config.rules}
        cart={cart}
        onBack={() => navigate(kit360From)}
        onOpenCart={() => openCart('kit360')}
      />
    ) : route === 'studio' && !studioKit ? (
      // Studio — Forma 360° katalogi (qidiruv, kategoriyalar, barcha formalar)
      <KitCatalogScreen t={t} favorites={favorites} onOpenKit={openKit} />
    ) : route === 'studio' ? (
      <StudioScreen
        t={t}
        kit={studioKit}
        cart={cart}
        rules={config.rules}
        onOpenCart={() => openCart('studio')}
        onClub={openClub}
        onPickKit={() => navigateTab('studio')}
        onBack={() => navigateTab('studio')}
      />
    ) : route === 'cart' ? (
      <CartScreen
        t={t}
        cart={cart}
        rules={config.rules}
        onBack={() => navigate(cartFrom)}
        onCheckout={() => navigate('checkout')}
      />
    ) : route === 'checkout' ? (
      <CheckoutScreen
        t={t}
        cart={cart}
        rules={config.rules}
        onBack={() => navigate('cart')}
        onPlaced={(order) => {
          setCheckoutAddressId(null); // keyingi buyurtmada yana asosiy manzil oldindan tanlansin
          openOrder(order.id, 'orders');
        }}
        onPickOnMap={() => openPicker(null, 'checkout')}
        onEditAddress={(address) => openPicker(address, 'checkout')}
        initialAddressId={checkoutAddressId}
      />
    ) : route === 'orders' ? (
      <OrdersScreen t={t} onOrder={(id) => openOrder(id, 'orders')} />
    ) : route === 'order' ? (
      <OrderDetailScreen t={t} orderId={orderId} rules={config.rules} onBack={() => navigate(orderFrom)} />
    ) : route === 'notifications' ? (
      <NotificationsScreen t={t} onBack={() => navigate(notifFrom)} />
    ) : route === 'profile' ? (
      <ProfileScreen
        t={t}
        auth={auth}
        language={store.language}
        setLanguage={store.setLanguage}
        onAccount={() => navigate('account')}
        onOrders={() => navigate('orders')}
        onAddresses={() => navigate('addresses')}
        onSupport={() => navigate('support')}
      />
    ) : route === 'account' ? (
      <AccountScreen
        t={t}
        auth={auth}
        onBack={() => navigate('profile')}
      />
    ) : route === 'support' ? (
      <SupportChatScreen t={t} onBack={() => navigate('profile')} />
    ) : route === 'wallet' ? (
      <WalletScreen t={t} telegramBot={config.telegramBot} onBack={() => navigate(walletFrom)} />
    ) : route === 'addresses' ? (
      <AddressesScreen
        t={t}
        refreshKey={addressesKey}
        onBack={() => navigate('profile')}
        onEdit={(address) => openPicker(address, 'addresses')}
      />
    ) : route === 'locationPicker' ? (
      <LocationPickerScreen
        t={t}
        key={pickerAddress?.id ?? 'new'}
        address={pickerAddress}
        onBackIntercept={setBackIntercept}
        onCancel={() => navigate(pickerFrom)}
        onSaved={(saved) => {
          setAddressesKey((k) => k + 1);
          if (pickerFrom === 'checkout' && saved?.id) setCheckoutAddressId(saved.id);
          navigate(pickerFrom);
        }}
      />
    ) : (
      <ProductScreen
        t={t}
        clubId={selectedClub?.clubId}
        kitId={selectedClub?.kitId}
        rules={config.rules}
        onBack={() => navigateTab('studio')}
        onCustomize={(product) => {
          setStudioKit(product);
          navigate('studio');
        }}
      />
    );

  // Tab bar stays visible everywhere in the main app (including the design
  // studio — only full-screen detail/settings pages hide it).
  const hideTabs = ['product', 'checkout', 'order', 'notifications', 'addresses', 'account', 'locationPicker', 'wallet', 'support'].includes(route);

  return (
    <CartContext.Provider value={cartValue}>
      <View style={styles.flex} {...edgeSwipe.panHandlers}>
        <Animated.View style={[styles.flex, { opacity: fadeAnim }]}>
          {content}
        </Animated.View>
      </View>
      {!hideTabs && (
        // Forma 360° ko'ruvchisi Studio katalogidan ochiladi — tab paneli Studio'ni faol ko'rsatadi
        <BottomTabs active={route === 'kit360' || route === 'catalog' ? 'studio' : route} onChange={navigateTab} t={t} />
      )}
    </CartContext.Provider>
  );
}

const styles = themedStyles(() => ({
  flex: { flex: 1 },
  loadingContainer: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));

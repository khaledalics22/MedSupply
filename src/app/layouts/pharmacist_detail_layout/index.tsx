import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Dimensions, Image, Modal, PanResponder, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { supabase } from '../../../lib/supabase';
import type { User } from '../../models/auth';
import { authService } from '../../models/auth_service';
import { t } from '../../i18n';
import { useAppState } from '../../state/app_state';
import { useAuthState } from '../../state/auth_state';
import { invalidateLayoutCachePrefix, useLazyLayoutCache } from '../../state/layout_cache';
import styles from './styles';

const SIGNED_URL_EXPIRY_SECONDS = 60 * 60;
const REFRESH_BEFORE_EXPIRY_MS = 5 * 60 * 1000;
const EMPTY_IMAGE_PATHS: string[] = [];

type SignedRegistrationImage = { path: string; uri: string; expiresAt: number };

export default function PharmacistDetailLayout({ pharmacistId, onBack }: { pharmacistId: string; onBack: () => void }) {
  const { orders, language } = useAppState();
  const { user } = useAuthState();
  const accountScope = user ? `${user.role}:${user.id}` : 'anon';
  const pharmacistCache = useLazyLayoutCache<User | null>(
    `admin:pharmacist-detail:${pharmacistId}:language=${language === 'ar' ? 'ar' : 'en'}`,
    async () => {
      const items = await authService.getPharmacists();
      return items.find((item) => item.id === pharmacistId) ?? null;
    },
    { scope: accountScope, layoutId: 'admin:pharmacist-detail' },
  );

  const [pharmacist, setPharmacist] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [approveVisible, setApproveVisible] = useState(false);
  const [rejectVisible, setRejectVisible] = useState(false);
  const [inactiveVisible, setInactiveVisible] = useState(false);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [signedImages, setSignedImages] = useState<SignedRegistrationImage[]>([]);
  const [imagesLoading, setImagesLoading] = useState(false);
  const [imagesError, setImagesError] = useState(false);
  const [viewerVisible, setViewerVisible] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const imageRequestId = useRef(0);
  const signedImagesRef = useRef(signedImages);
  signedImagesRef.current = signedImages;
  const refreshedAfterImageError = useRef(new Set<string>());
  const isArabic = language === 'ar';
  const textDirection = isArabic ? 'rtl' : 'ltr';
  const textAlign = isArabic ? 'right' : 'left';

  useEffect(() => {
    setLoading(pharmacistCache.loading);
    setError(pharmacistCache.error ? t('unableLoadPharmacist', language) : '');
    if (pharmacistCache.data !== null) setPharmacist(pharmacistCache.data);
  }, [pharmacistCache.loading, pharmacistCache.error, pharmacistCache.data, language]);

  const rawImagePaths = pharmacist?.pharmacyImageUrls ?? EMPTY_IMAGE_PATHS;
  const imagePaths = useMemo(() => {
    const uniquePaths = new Set<string>();
    for (const value of rawImagePaths) {
      const path = value.trim();
      if (path && !path.startsWith('/') && !path.startsWith('http://') && !path.startsWith('https://')) {
        uniquePaths.add(path);
      }
    }
    return Array.from(uniquePaths);
  }, [rawImagePaths]);
  const hasInvalidImagePaths = rawImagePaths.some((value) => {
    const path = value.trim();
    return !path || path.startsWith('/') || path.startsWith('http://') || path.startsWith('https://');
  });
  // The Android viewer measures images with Image.getSizeWithHeaders; provide
  // an explicit header map while the signed URL itself carries authorization.
  const viewerImages = useMemo(() => signedImages.map(({ uri }) => ({ uri, headers: {} })), [signedImages]);

  const refreshSignedImageUrls = useCallback(async (): Promise<SignedRegistrationImage[] | null> => {
    const requestId = ++imageRequestId.current;
    if (imagePaths.length === 0) {
      signedImagesRef.current = [];
      setSignedImages([]);
      setImagesError(hasInvalidImagePaths);
      setImagesLoading(false);
      return hasInvalidImagePaths ? null : [];
    }
    if (!supabase) {
      setImagesError(true);
      setImagesLoading(false);
      return null;
    }

    setImagesLoading(true);
    try {
      const { data, error: signedUrlError } = await supabase.storage
        .from('pharmacy-registration-images')
        .createSignedUrls(imagePaths, SIGNED_URL_EXPIRY_SECONDS);
      if (requestId !== imageRequestId.current) return null;

      const expiresAt = Date.now() + SIGNED_URL_EXPIRY_SECONDS * 1000;
      const freshByPath = new Map<string, SignedRegistrationImage>();
      for (const result of data ?? []) {
        if (result.path && result.signedUrl) {
          freshByPath.set(result.path, { path: result.path, uri: result.signedUrl, expiresAt });
        }
      }

      const hasRetrievalFailure = Boolean(signedUrlError) || hasInvalidImagePaths || freshByPath.size < imagePaths.length;
      const existingByPath = new Map(signedImagesRef.current.map((image) => [image.path, image]));
      const nextImages = imagePaths.flatMap((path) => {
        const fresh = freshByPath.get(path);
        if (fresh) return [fresh];
        const existing = existingByPath.get(path);
        return existing ? [existing] : [];
      });
      signedImagesRef.current = nextImages;
      setSignedImages(nextImages);
      setImagesError(hasRetrievalFailure);
      setImagesLoading(false);
      return nextImages;
    } catch {
      if (requestId === imageRequestId.current) {
        setImagesError(true);
        setImagesLoading(false);
      }
      return null;
    }
  }, [hasInvalidImagePaths, imagePaths]);

  useEffect(() => {
    refreshedAfterImageError.current.clear();
    void refreshSignedImageUrls();
    return () => { imageRequestId.current += 1; };
  }, [refreshSignedImageUrls]);

  useEffect(() => {
    if (signedImages.length === 0) return undefined;
    const earliestExpiry = Math.min(...signedImages.map((image) => image.expiresAt));
    const refreshDelay = Math.max(60_000, earliestExpiry - Date.now() - REFRESH_BEFORE_EXPIRY_MS);
    const timer = setTimeout(() => { void refreshSignedImageUrls(); }, refreshDelay);
    return () => clearTimeout(timer);
  }, [refreshSignedImageUrls, signedImages]);

  const openImageViewer = async (index: number) => {
    let image: SignedRegistrationImage | undefined = signedImages[index];
    if (!image) return;

    if (image.expiresAt - Date.now() <= REFRESH_BEFORE_EXPIRY_MS) {
      const selectedPath = image.path;
      const refreshed = await refreshSignedImageUrls();
      const refreshedImage = refreshed?.find((candidate) => candidate.path === selectedPath);
      image = refreshedImage;
      if (!image || image.expiresAt <= Date.now()) return;
    }

    const isAbsoluteHttpUrl = image.uri.startsWith('https://') || image.uri.startsWith('http://');
    if (!isAbsoluteHttpUrl) {
      setImagesError(true);
      return;
    }

    try {
      let accessible = await Image.prefetch(image.uri);
      if (!accessible) {
        const refreshed = await refreshSignedImageUrls();
        const freshImage = refreshed?.find((candidate) => candidate.path === image?.path);
        if (!freshImage || freshImage.expiresAt <= Date.now()) {
          setImagesError(true);
          return;
        }
        image = freshImage;
        accessible = await Image.prefetch(image.uri);
      }
      if (!accessible) {
        setImagesError(true);
        return;
      }
    } catch {
      setImagesError(true);
      return;
    }

    const currentIndex = signedImagesRef.current.findIndex((candidate) => candidate.path === image?.path);
    if (currentIndex < 0) return;
    setViewerIndex(currentIndex);
    setViewerVisible(true);
  };

  const handleThumbnailError = (path: string) => {
    if (refreshedAfterImageError.current.has(path)) return;
    refreshedAfterImageError.current.add(path);
    void refreshSignedImageUrls();
  };

  const refresh = async () => {
    invalidateLayoutCachePrefix('admin:pharmacists:', accountScope);
    pharmacistCache.refresh();
  };
  const orderHistory = useMemo(() => orders.filter((order) => order.pharmacistId === pharmacistId), [orders, pharmacistId]);

  const approve = async () => {
    if (!pharmacist || pharmacist.accountStatus !== 'pending' || submitting) return;
    setSubmitting(true); setError('');
    try { await authService.setPharmacistStatus(pharmacist.id, 'approved'); await refresh(); setApproveVisible(false); setFeedback(t('pharmacistApproved', language)); }
    catch (caught) { setError(caught instanceof Error ? caught.message : t('unableApprovePharmacist', language)); } finally { setSubmitting(false); }
  };

  const reject = async () => {
    if (!pharmacist || pharmacist.accountStatus !== 'pending' || submitting) return;
    if (!reason.trim()) { setError(t('rejectionReasonRequired', language)); return; }
    setSubmitting(true); setError('');
    try { await authService.setPharmacistStatus(pharmacist.id, 'rejected', reason); await refresh(); setRejectVisible(false); setReason(''); setFeedback(t('pharmacistRejected', language)); }
    catch (caught) { setError(caught instanceof Error ? caught.message : t('unableRejectPharmacist', language)); } finally { setSubmitting(false); }
  };

  const deactivate = async () => {
    if (!pharmacist || pharmacist.accountStatus !== 'approved' || submitting) return;
    setSubmitting(true); setError('');
    try { await authService.setPharmacistStatus(pharmacist.id, 'inactive'); await refresh(); setInactiveVisible(false); setFeedback(t('pharmacistDeactivated', language)); }
    catch (caught) { setError(caught instanceof Error ? caught.message : t('unableDeactivatePharmacist', language)); } finally { setSubmitting(false); }
  };

  const reactivate = async () => {
    if (!pharmacist || pharmacist.accountStatus !== 'inactive' || submitting) return;
    setSubmitting(true); setError('');
    try {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { error } = await supabase.rpc('reactivate_pharmacist', { p_target_id: pharmacist.id });
      if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
      await refresh(); setFeedback(t('pharmacistReactivated', language));
    } catch (caught) { setError(caught instanceof Error ? caught.message : t('unableReactivatePharmacist', language)); } finally { setSubmitting(false); }
  };

  const ViewerHeader = ({ imageIndex: _imageIndex }: { imageIndex: number }) => (
    <View style={[styles.viewerHeader, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
      <TouchableOpacity style={styles.viewerCloseButton} onPress={() => setViewerVisible(false)} accessibilityRole="button" accessibilityLabel={t('closeImageViewer', language)}>
        <Ionicons name="close" size={22} color="#FFFFFF" />
        <Text style={styles.viewerControlText}>{t('closeImageViewer', language)}</Text>
      </TouchableOpacity>
    </View>
  );

  const ViewerFooter = ({ imageIndex }: { imageIndex: number }) => (
    <View style={[styles.viewerFooter, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
      <TouchableOpacity
        style={[styles.viewerNavigationButton, imageIndex <= 0 && styles.viewerNavigationDisabled]}
        onPress={() => setViewerIndex(Math.max(0, imageIndex - 1))}
        disabled={imageIndex <= 0}
        accessibilityRole="button"
        accessibilityLabel={t('previousImage', language)}
      >
        <Ionicons name={isArabic ? 'chevron-forward' : 'chevron-back'} size={20} color="#FFFFFF" />
        <Text style={styles.viewerControlText}>{t('previousImage', language)}</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.viewerNavigationButton, imageIndex >= signedImages.length - 1 && styles.viewerNavigationDisabled]}
        onPress={() => setViewerIndex(Math.min(signedImages.length - 1, imageIndex + 1))}
        disabled={imageIndex >= signedImages.length - 1}
        accessibilityRole="button"
        accessibilityLabel={t('nextImage', language)}
      >
        <Text style={styles.viewerControlText}>{t('nextImage', language)}</Text>
        <Ionicons name={isArabic ? 'chevron-back' : 'chevron-forward'} size={20} color="#FFFFFF" />
      </TouchableOpacity>
    </View>
  );

  if (loading) return <View style={[styles.container, { direction: textDirection }]}><Text style={[styles.loading, { textAlign, writingDirection: textDirection }]}>{t('loadingPharmacist', language)}</Text></View>;
  if (!pharmacist) return <View style={[styles.container, { direction: textDirection }]}><View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity><Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('pharmacistNotFound', language)}</Text></View></View>;

  return (
    <View style={[styles.container, { direction: textDirection }]}>
      <View style={[styles.header, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.backButton} onPress={onBack}><Ionicons name="arrow-back" size={20} color="#FFFFFF" /></TouchableOpacity><Text style={[styles.title, { textAlign, writingDirection: textDirection }]}>{t('pharmacistDetails', language)}</Text><View style={styles.headerSpace} /></View>
      <ScrollView contentContainerStyle={styles.content}>
        {feedback ? <Text style={[styles.success, { textAlign, writingDirection: textDirection }]}>{feedback}</Text> : null}
        {error ? <Text style={[styles.error, { textAlign, writingDirection: textDirection }]}>{error}</Text> : null}

        <View style={styles.card}>
          <View style={[styles.identity, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><View style={styles.avatar}><Ionicons name="person-outline" size={30} color="#208AEF" /></View><View style={styles.identityText}><Text style={[styles.name, { textAlign, writingDirection: textDirection }]}>{pharmacist.fullName}</Text><Text style={[styles.statusText, { textAlign, writingDirection: textDirection }]}>{t(pharmacist.accountStatus ?? 'pending', language)}</Text></View></View>
          <Info language={language} label={t('email', language)} value={pharmacist.email} /><Info language={language} label={t('phone', language)} value={pharmacist.phone ?? t('unavailable', language)} /><Info language={language} label={t('registered', language)} value={new Date(pharmacist.createdAt).toLocaleString()} />
        </View>

        <View style={styles.card}><Text style={[styles.sectionTitle, { textAlign, writingDirection: textDirection }]}>{t('pharmacyInformationLabel', language)}</Text><Info language={language} label={t('pharmacyNameLabel', language)} value={pharmacist.pharmacyName ?? t('notProvided', language)} /><Info language={language} label={t('address', language)} value={pharmacist.pharmacyAddress ?? t('notProvided', language)} /></View>
        <View style={styles.card}>
          <Text style={[styles.sectionTitle, { textAlign, writingDirection: textDirection }]}>{t('registrationImagesTitle', language)}</Text>
          {imagesLoading && signedImages.length === 0 ? <ActivityIndicator style={styles.imagesLoading} color="#208AEF" /> : null}
          {signedImages.length > 0 ? (
            <>
              <View style={[styles.imageGrid, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}>
                {signedImages.map((image, index) => (
                  <TouchableOpacity key={image.path} style={styles.imageThumbnailButton} onPress={() => void openImageViewer(index)} activeOpacity={0.85} accessibilityRole="imagebutton">
                    <Image source={viewerImages[index]} style={styles.imageThumbnail} resizeMode="cover" onError={() => handleThumbnailError(image.path)} />
                  </TouchableOpacity>
                ))}
              </View>
              {imagesLoading ? <ActivityIndicator style={styles.imagesLoading} size="small" color="#208AEF" /> : null}
              {imagesError ? <Text style={[styles.imageError, { textAlign, writingDirection: textDirection }]}>{t('unableLoadRegistrationImages', language)}</Text> : null}
            </>
          ) : imagesLoading ? null : imagesError ? (
            <Text style={[styles.imageError, { textAlign, writingDirection: textDirection }]}>{t('unableLoadRegistrationImages', language)}</Text>
          ) : (
            <Text style={[styles.empty, { textAlign, writingDirection: textDirection }]}>{t('noRegistrationImages', language)}</Text>
          )}
        </View>
        {pharmacist.rejectionReason ? <View style={styles.rejection}><Text style={[styles.rejectionLabel, { textAlign, writingDirection: textDirection }]}>{t('rejectionReason', language)}</Text><Text style={[styles.rejectionText, { textAlign, writingDirection: textDirection }]}>{pharmacist.rejectionReason}</Text></View> : null}

        {pharmacist.accountStatus === 'pending' ? <View style={[styles.actions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.rejectButton} onPress={() => setRejectVisible(true)}><Text style={styles.rejectText}>{t('reject', language)}</Text></TouchableOpacity><TouchableOpacity style={styles.approveButton} onPress={() => setApproveVisible(true)}><Text style={styles.approveText}>{t('approve', language)}</Text></TouchableOpacity></View> : null}
        {pharmacist.accountStatus === 'approved' ? <TouchableOpacity style={styles.inactiveButton} onPress={() => setInactiveVisible(true)}><Text style={styles.inactiveText}>{t('deactivateAccount', language)}</Text></TouchableOpacity> : null}
        {pharmacist.accountStatus === 'inactive' ? <TouchableOpacity style={styles.approveButton} onPress={() => void reactivate()}><Text style={styles.approveText}>{t('reactivateAccount', language)}</Text></TouchableOpacity> : null}

        <View style={styles.card}><Text style={[styles.sectionTitle, { textAlign, writingDirection: textDirection }]}>{t('orderHistory', language)}</Text>{orderHistory.length === 0 ? <Text style={[styles.empty, { textAlign, writingDirection: textDirection }]}>{t('noOrdersFoundShort', language)}</Text> : orderHistory.map((order) => <View key={order.id} style={styles.orderRow}><Text style={[styles.orderId, { textAlign, writingDirection: textDirection }]}>{order.id}</Text><Text style={[styles.orderMeta, { textAlign, writingDirection: textDirection }]}>{t(order.status as 'pending' | 'approved' | 'rejected' | 'completed', language)} • {order.totalItems} {t('itemsLabel', language)} • {order.totalPrice.toFixed(2)} EGP</Text></View>)}</View>
        {pharmacist.accountDecisions?.length ? <View style={styles.card}><Text style={[styles.sectionTitle, { textAlign, writingDirection: textDirection }]}>{t('decisionHistory', language)}</Text>{pharmacist.accountDecisions.map((decision, index) => <View key={`${decision.decidedAt}-${index}`} style={styles.orderRow}><Text style={[styles.orderId, { textAlign, writingDirection: textDirection }]}>{t(decision.status as 'pending' | 'approved' | 'rejected' | 'inactive' | 'reactivated', language)}</Text><Text style={[styles.orderMeta, { textAlign, writingDirection: textDirection }]}>{new Date(decision.decidedAt).toLocaleString()}</Text>{decision.reason ? <Text style={[styles.orderMeta, { textAlign, writingDirection: textDirection }]}>{t('reason', language)}: {decision.reason}</Text> : null}</View>)}</View> : null}
      </ScrollView>

      <Modal visible={viewerVisible} transparent={false} presentationStyle="overFullScreen" animationType="fade" onRequestClose={() => setViewerVisible(false)} supportedOrientations={['portrait']}>
        <View style={styles.viewerContainer}>
          {signedImages[viewerIndex] ? (
            <FullScreenRegistrationImage
              key={signedImages[viewerIndex].uri}
              uri={signedImages[viewerIndex].uri}
              onLoadError={() => {
                void refreshSignedImageUrls();
                setImagesError(true);
              }}
            />
          ) : null}
          <ViewerHeader imageIndex={viewerIndex} />
          <ViewerFooter imageIndex={viewerIndex} />
        </View>
      </Modal>

      <Modal visible={approveVisible} transparent animationType="fade" onRequestClose={() => setApproveVisible(false)}><View style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={[styles.modalTitle, { textAlign, writingDirection: textDirection }]}>{t('approvePharmacistQuestion', language)}</Text><Text style={[styles.modalText, { textAlign, writingDirection: textDirection }]}>{t('approvePharmacistText', language)}</Text><View style={[styles.modalActions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.cancelButton} onPress={() => setApproveVisible(false)}><Text style={styles.cancelText}>{t('cancel', language)}</Text></TouchableOpacity><TouchableOpacity style={styles.confirmApprove} onPress={() => void approve()}><Text style={styles.confirmText}>{submitting ? t('pleaseWait', language) : t('approve', language)}</Text></TouchableOpacity></View></View></View></Modal>
      <Modal visible={rejectVisible} transparent animationType="fade" onRequestClose={() => setRejectVisible(false)}><View style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={[styles.modalTitle, { textAlign, writingDirection: textDirection }]}>{t('rejectPharmacistQuestion', language)}</Text><TextInput value={reason} onChangeText={setReason} placeholder={t('rejectionReason', language)} style={[styles.reasonInput, { textAlign, writingDirection: textDirection }]} multiline /><View style={[styles.modalActions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.cancelButton} onPress={() => setRejectVisible(false)}><Text style={styles.cancelText}>{t('cancel', language)}</Text></TouchableOpacity><TouchableOpacity style={styles.confirmReject} onPress={() => void reject()}><Text style={styles.confirmText}>{submitting ? t('pleaseWait', language) : t('reject', language)}</Text></TouchableOpacity></View></View></View></Modal>
      <Modal visible={inactiveVisible} transparent animationType="fade" onRequestClose={() => setInactiveVisible(false)}><View style={styles.modalBackdrop}><View style={styles.modalCard}><Text style={[styles.modalTitle, { textAlign, writingDirection: textDirection }]}>{t('deactivateAccountQuestion', language)}</Text><Text style={[styles.modalText, { textAlign, writingDirection: textDirection }]}>{t('deactivateAccountText', language)}</Text><View style={[styles.modalActions, { flexDirection: isArabic ? 'row-reverse' : 'row' }]}><TouchableOpacity style={styles.cancelButton} onPress={() => setInactiveVisible(false)}><Text style={styles.cancelText}>{t('cancel', language)}</Text></TouchableOpacity><TouchableOpacity style={styles.confirmReject} onPress={() => void deactivate()}><Text style={styles.confirmText}>{t('deactivate', language)}</Text></TouchableOpacity></View></View></View></Modal>
    </View>
  );
}

function Info({ language, label, value }: { language: 'en' | 'ar'; label: string; value: string }) { const textDirection = language === 'ar' ? 'rtl' : 'ltr'; const textAlign = language === 'ar' ? 'right' : 'left'; return <View style={styles.infoRow}><Text style={[styles.infoLabel, { textAlign, writingDirection: textDirection }]}>{label}</Text><Text style={[styles.infoValue, { textAlign, writingDirection: textDirection }]}>{value}</Text></View>; }

function FullScreenRegistrationImage({ uri, onLoadError }: { uri: string; onLoadError: () => void }) {
  const scale = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const initial = useRef({ distance: 0, scale: 1, x: 0, y: 0 });
  const currentScale = useRef(1);
  const currentTranslateX = useRef(0);
  const currentTranslateY = useRef(0);
  const lastTapAt = useRef(0);
  const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null);
  const screen = Dimensions.get('window');

  useEffect(() => {
    currentScale.current = 1;
    currentTranslateX.current = 0;
    currentTranslateY.current = 0;
    scale.setValue(1);
    translateX.setValue(0);
    translateY.setValue(0);
  }, [uri, scale, translateX, translateY]);

  useEffect(() => {
    let cancelled = false;
    Image.getSize(
      uri,
      (width, height) => {
        if (!cancelled) setImageSize({ width, height });
      },
      () => {
        if (!cancelled) onLoadError();
      },
    );
    return () => { cancelled = true; };
  }, [uri, onLoadError]);

  const fitScale = imageSize
    ? Math.min(screen.width / imageSize.width, screen.height / imageSize.height)
    : 1;
  const width = imageSize ? imageSize.width * fitScale : screen.width;
  const height = imageSize ? imageSize.height * fitScale : screen.height;

  const clampTranslation = (nextX: number, nextY: number, zoom: number) => {
    const scaledWidth = width * zoom;
    const scaledHeight = height * zoom;

    // Keep at least 25% of the zoomed image inside the viewport on each axis.
    const horizontalLimit = Math.max(0, (scaledWidth - screen.width * 0.25) / 2);
    const verticalLimit = Math.max(0, (scaledHeight - screen.height * 0.25) / 2);

    return {
      x: zoom > 1 ? Math.max(-horizontalLimit, Math.min(horizontalLimit, nextX)) : 0,
      y: zoom > 1 ? Math.max(-verticalLimit, Math.min(verticalLimit, nextY)) : 0,
    };
  };

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event) => {
      const touches = event.nativeEvent.touches;
      if (touches.length === 2) {
        const [a, b] = touches;
        initial.current.distance = Math.hypot(b.pageX - a.pageX, b.pageY - a.pageY);
        initial.current.scale = currentScale.current;
      } else {
        initial.current.x = currentTranslateX.current;
        initial.current.y = currentTranslateY.current;
      }
    },
    onPanResponderMove: (event, gestureState) => {
      const touches = event.nativeEvent.touches;
      if (touches.length === 2) {
        const [a, b] = touches;
        const distance = Math.hypot(b.pageX - a.pageX, b.pageY - a.pageY);
        if (initial.current.distance > 0) {
          const nextScale = Math.max(1, Math.min(5, initial.current.scale * (distance / initial.current.distance)));
          const bounded = clampTranslation(currentTranslateX.current, currentTranslateY.current, nextScale);
          currentScale.current = nextScale;
          currentTranslateX.current = bounded.x;
          currentTranslateY.current = bounded.y;
          scale.setValue(nextScale);
          translateX.setValue(bounded.x);
          translateY.setValue(bounded.y);
        }
      } else if (currentScale.current > 1) {
        const bounded = clampTranslation(
          initial.current.x + gestureState.dx,
          initial.current.y + gestureState.dy,
          currentScale.current,
        );
        currentTranslateX.current = bounded.x;
        currentTranslateY.current = bounded.y;
        translateX.setValue(bounded.x);
        translateY.setValue(bounded.y);
      }
    },
    onPanResponderRelease: (event, gestureState) => {
      if (Math.abs(gestureState.dx) < 8 && Math.abs(gestureState.dy) < 8 && event.nativeEvent.touches.length === 0) {
        const now = Date.now();
        if (now - lastTapAt.current < 300) {
          const nextScale = currentScale.current > 1 ? 1 : 2.5;
          currentScale.current = nextScale;
          currentTranslateX.current = 0;
          currentTranslateY.current = 0;
          Animated.parallel([
            Animated.timing(scale, { toValue: nextScale, duration: 180, useNativeDriver: true }),
            Animated.timing(translateX, { toValue: 0, duration: 180, useNativeDriver: true }),
            Animated.timing(translateY, { toValue: 0, duration: 180, useNativeDriver: true }),
          ]).start();
          lastTapAt.current = 0;
        } else {
          lastTapAt.current = now;
        }
      }
    },
  }), [scale, translateX, translateY, width, height, screen.width, screen.height]);

  return (
    <View style={styles.viewerImageCanvas} {...panResponder.panHandlers}>
      <Animated.Image
        source={{ uri }}
        resizeMode="contain"
        style={[styles.viewerImage, { width, height, transform: [{ translateX }, { translateY }, { scale }] }]}
        onError={onLoadError}
      />
    </View>
  );
}

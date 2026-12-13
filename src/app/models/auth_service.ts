import { clearSupabaseSession, supabase } from '../../lib/supabase';
import type { PasswordChangeInput, ProfileUpdateInput, RegistrationInput, SessionRestoreResult, User } from './auth';
import { AuthenticationError, AuthSessionInvalidError, ProfileAccountStatusError, ProfileMissingError, ProfileTemporaryError, RegistrationError } from './auth';
import * as ExpoFileSystem from 'expo-file-system/legacy';

function authDiag(event: string, details?: Record<string, unknown>): void {
  if (__DEV__) console.log(`[DIAG][auth] ${event}`, { at: new Date().toISOString(), ...(details ?? {}) });
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function profileToUser(profile: Record<string, unknown>): User {
  if (profile.role !== 'admin' && profile.role !== 'pharmacist') {
    throw new ProfileTemporaryError('Your profile has an unrecognized account role. Please contact an administrator.');
  }

  return {
    id: String(profile.id),
    fullName: String(profile.full_name ?? ''),
    email: String(profile.email ?? ''),
    phone: profile.phone ? String(profile.phone) : undefined,
    pharmacyName: profile.pharmacy_name ? String(profile.pharmacy_name) : undefined,
    pharmacyAddress: profile.pharmacy_address ? String(profile.pharmacy_address) : undefined,
    pharmacyImageUrls: Array.isArray(profile.pharmacy_image_urls) ? profile.pharmacy_image_urls.map((value) => String(value)) : undefined,
    profilePicture: profile.profile_picture ? String(profile.profile_picture) : undefined,
    role: profile.role === 'admin' ? 'admin' : 'pharmacist',
    accountStatus: profile.account_status as User['accountStatus'],
    rejectionReason: profile.rejection_reason ? String(profile.rejection_reason) : undefined,
    createdAt: String(profile.created_at ?? new Date().toISOString()),
    areaId: profile.area_id ? String(profile.area_id) : undefined,
  };
}

async function getAuthorizedProfile(): Promise<User> {
  authDiag('profile load started');
  if (!supabase) throw new ProfileTemporaryError('Supabase is not configured.');

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) {
    authDiag('getUser failed', { errorCode: userError.code ?? 'AUTH_ERROR' });
    if (isInvalidRefreshTokenError(userError)) {
      authDiag('confirmed invalid refresh token during getUser');
      throw new AuthSessionInvalidError('Your session has expired. Please sign in again.');
    }
    const code = (userError.code ?? '').toLowerCase();
    const message = (userError.message ?? '').toLowerCase();
    const confirmedInvalid = code.includes('session') || code.includes('jwt') || code.includes('refresh') || message.includes('invalid jwt') || message.includes('session not found') || message.includes('refresh token');
    if (confirmedInvalid) throw new AuthSessionInvalidError(userError.message);
    throw new ProfileTemporaryError(`Unable to verify the current session temporarily (${userError.code ?? 'AUTH_ERROR'}: ${userError.message}).`);
  }
  const authUser = userData.user;
  authDiag('session user verified', { userId: authUser?.id });
  if (!authUser) throw new AuthSessionInvalidError('You are not signed in.');

  const { data, error } = await supabase
    .from('profiles')
    .select('id,full_name,email,phone,pharmacy_name,pharmacy_address,pharmacy_image_urls,profile_picture,area_id,role,account_status,rejection_reason,created_at')
    .eq('id', authUser.id)
    .maybeSingle();

  if (error) {
    authDiag('profile query failed', { errorCode: error.code ?? 'DB_ERROR' });
    throw new ProfileTemporaryError(`Unable to retrieve your profile (${error.code ?? 'DB_ERROR'}: ${error.message}).`);
  }
  if (!data) {
    authDiag('profile load failed', { reason: 'profile missing' });
    throw new ProfileMissingError('Your profile could not be found. Please contact an administrator.');
  }

  const user = profileToUser(data);
  authDiag('profile load completed', { userId: user.id, role: user.role, accountStatus: user.accountStatus });
  if (user.role === 'admin') return user;
  if (user.accountStatus === 'approved') return user;
  if (user.accountStatus === 'pending') {
    throw new ProfileAccountStatusError('pending', 'Your account is pending Admin approval.');
  }
  if (user.accountStatus === 'rejected') {
    const reason = typeof data.rejection_reason === 'string' ? data.rejection_reason.trim() : '';
    throw new ProfileAccountStatusError(
      'rejected',
      reason ? `Your registration has been rejected: ${reason}` : 'Your registration has been rejected.',
      reason || undefined,
    );
  }
  if (user.accountStatus === 'inactive') {
    throw new ProfileAccountStatusError('inactive', 'This pharmacist account is inactive and cannot access the application.');
  }
  throw new ProfileTemporaryError('Your pharmacist account status could not be resolved. Please contact an administrator.');
}

function extensionForImage(image: { name: string; mimeType: string }): string {
  const fromName = image.name.split('.').pop()?.toLowerCase();
  if (fromName && ['jpg', 'jpeg', 'png', 'webp'].includes(fromName)) return fromName === 'jpeg' ? 'jpg' : fromName;
  if (image.mimeType === 'image/png') return 'png';
  if (image.mimeType === 'image/webp') return 'webp';
  return 'jpg';
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = globalThis.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}

function uniqueRegistrationImagePath(userId: string, index: number, image: { name: string; mimeType: string }): string {
  const extension = extensionForImage(image);
  const cryptoApi = globalThis as typeof globalThis & { crypto?: { randomUUID?: () => string } };
  const uniqueId = cryptoApi.crypto?.randomUUID
    ? cryptoApi.crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}-${index}`;
  return `${userId}/${uniqueId}.${extension}`;
}

async function cleanupRegistrationImagePaths(paths: string[]): Promise<void> {
  if (!supabase || paths.length === 0) return;
  const { error } = await supabase.storage
    .from('pharmacy-registration-images')
    .remove(paths);
  if (error) authDiag('registration image cleanup failed', { errorCode: error.name });
}

async function uploadRegistrationImages(userId: string, images: NonNullable<RegistrationInput['pharmacyImages']>): Promise<string[]> {
  if (!supabase || images.length === 0) return [];

  const uploadedPaths: string[] = [];
  for (let index = 0; index < images.length; index += 1) {
    const image = images[index];
    const base64 = await ExpoFileSystem.readAsStringAsync(image.uri, { encoding: ExpoFileSystem.EncodingType.Base64 });
    const body = base64ToArrayBuffer(base64);
    const path = uniqueRegistrationImagePath(userId, index, image);

    const { data, error } = await supabase.storage
      .from('pharmacy-registration-images')
      .upload(path, body, {
        contentType: image.mimeType,
        cacheControl: '3600',
        upsert: false,
      });

    if (error || !data) {
      await cleanupRegistrationImagePaths(uploadedPaths);
      authDiag('registration image upload failed', { index, errorCode: error?.name });
      throw new Error('One or more pharmacy images could not be uploaded.');
    }
    uploadedPaths.push(data.path);
  }
  return uploadedPaths;
}

export class AuthService {
  async register(input: RegistrationInput): Promise<User> {
    if (!supabase) throw new ProfileTemporaryError('Supabase is not configured.');

    const fullName = input.fullName.trim();
    const email = normalizeEmail(input.email);
    const phone = input.phone.trim();
    const pharmacyName = input.pharmacyName?.trim() ?? '';
    const pharmacyAddress = input.pharmacyAddress?.trim() ?? '';
    const areaId = input.areaId?.trim() ?? '';

    if (!fullName || !email || !phone || !pharmacyName || !pharmacyAddress || !areaId || !input.password || !input.confirmPassword) {
      throw new RegistrationError('Please complete all required fields.');
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new RegistrationError('Please enter a valid email address.');
    if (!/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(input.password)) {
      throw new RegistrationError('Password must be at least 8 characters and include a letter and number.');
    }
    if (input.password !== input.confirmPassword) throw new RegistrationError('Passwords do not match.');

    const { data, error } = await supabase.auth.signUp({
      email,
      password: input.password,
      options: {
        data: {
          full_name: fullName,
          phone,
          pharmacy_name: pharmacyName,
          pharmacy_address: pharmacyAddress,
          area_id: areaId,
        },
      },
    });

    if (error) {
      authDiag('sign-up failed', { code: error.code, message: error.message });
      if (error.message.toLowerCase().includes('already registered')) {
        throw new RegistrationError('An account with this email already exists.');
      }
      throw new RegistrationError(error.message);
    }
    if (!data.user) throw new RegistrationError('Registration could not be completed.');

    const emailConfirmationRequired = data.session == null;

    if (!emailConfirmationRequired && input.pharmacyImages && input.pharmacyImages.length > 0) {
      if (input.pharmacyImages.length > 10) {
        throw new RegistrationError('At most 10 pharmacy images are allowed.');
      }

      const uploadedPaths = await uploadRegistrationImages(data.user.id, input.pharmacyImages);
      const { error: profileUpdateError } = await supabase.rpc('update_my_profile', {
        p_changes: { pharmacy_image_urls: uploadedPaths },
      });

      if (profileUpdateError) {
        await cleanupRegistrationImagePaths(uploadedPaths);
        authDiag('registration image profile association failed', {
          code: profileUpdateError.code,
          message: profileUpdateError.message,
        });
        throw new ProfileTemporaryError('Pharmacy images could not be associated with the profile. The account remains pending.');
      }
    }

    if (!emailConfirmationRequired) {
      try {
        await getAuthorizedProfile();
      } catch (caught) {
        if (caught instanceof ProfileAccountStatusError && caught.status === 'pending') {
          await clearSupabaseSession('local');
        } else if (caught instanceof ProfileMissingError) {
          await clearSupabaseSession('local');
          throw caught;
        } else {
          throw caught;
        }
      }
    }

    return {
      id: data.user.id,
      fullName,
      email,
      phone,
      pharmacyName,
      pharmacyAddress,
      role: 'pharmacist',
      accountStatus: 'pending',
      areaId,
      createdAt: data.user.created_at,
      emailConfirmationRequired,
    };
  }

  async login(email: string, password: string): Promise<User> {
    if (!supabase) throw new ProfileTemporaryError('Supabase is not configured.');

    authDiag('login started');
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail || !password) throw new Error('Please enter your email and password.');

    const { error } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });
    if (error) {
      authDiag('password sign-in failed', { errorCode: error.code });
      throw new AuthenticationError(error.message === 'Invalid login credentials' ? 'Invalid email or password.' : error.message);
    }
    authDiag('password sign-in succeeded');

    try {
      const user = await getAuthorizedProfile();
      authDiag('login profile accepted', { userId: user.id, role: user.role });
      return user;
    } catch (caught) {
      if (caught instanceof ProfileAccountStatusError) {
        authDiag('login account status restricted', { status: caught.status });
        const status = caught.status;
        throw caught;
      }
      if (caught instanceof ProfileMissingError || caught instanceof ProfileTemporaryError) {
        authDiag('login profile temporarily unavailable; session preserved', { reason: caught.message });
        throw caught;
      }
      if (caught instanceof AuthSessionInvalidError) {
        authDiag('confirmed invalid session during login; signing out', { reason: caught.message });
        await clearSupabaseSession('local');
        throw caught;
      }
      authDiag('login profile unknown failure; session preserved', { reason: caught instanceof Error ? caught.message : 'unknown' });
      throw caught;
    }
  }

  async restoreSession(): Promise<SessionRestoreResult> {
    authDiag('restore session started');
    if (!supabase) {
      authDiag('restore session failed', { reason: 'supabase unavailable' });
      return { kind: 'profile-error', message: 'Supabase is unavailable. Please try again.' };
    }

    const { data, error } = await supabase.auth.getSession();
    authDiag('getSession completed', { hasSession: Boolean(data.session), errorCode: error?.code });

    if (error) {
      const code = (error.code ?? '').toLowerCase();
      const confirmedInvalid = code.includes('session') || code.includes('jwt') || code.includes('refresh');
      if (confirmedInvalid) {
        authDiag('confirmed invalid session from getSession', { errorCode: error.code });
        await clearSupabaseSession('local');
        return { kind: 'invalid-session', message: 'Your session has expired. Please sign in again.' };
      }
      return { kind: 'profile-error', message: 'Session status could not be refreshed temporarily. Please retry.' };
    }

    if (!data.session) return { kind: 'no-session' };

    try {
      const restored = await getAuthorizedProfile();
      authDiag('restore session completed', { userId: restored.id, role: restored.role });
      return { kind: 'authenticated', user: restored };
    } catch (caught) {
      if (isInvalidRefreshTokenError(caught)) {
        authDiag('confirmed invalid refresh token during restore');
        await clearSupabaseSession('local');
        return { kind: 'invalid-session', message: 'Your session has expired. Please sign in again.' };
      }
      if (caught instanceof AuthSessionInvalidError) {
        authDiag('confirmed invalid session during profile restore', { reason: caught.message });
        await clearSupabaseSession('local');
        return { kind: 'invalid-session', message: caught.message };
      }
      if (caught instanceof ProfileMissingError) {
        authDiag('profile missing during restore; session preserved');
        return { kind: 'missing-profile', message: caught.message };
      }
      if (caught instanceof ProfileTemporaryError) {
        authDiag('temporary profile failure; session preserved', { reason: caught.message });
        return { kind: 'profile-error', message: caught.message };
      }
      if (caught instanceof ProfileAccountStatusError) {
        authDiag('account status resolved; session preserved', { status: caught.status });
        return { kind: 'account-status', status: caught.status, message: caught.message, rejectionReason: caught.rejectionReason };
      }
      authDiag('unknown restore failure; session preserved', { reason: caught instanceof Error ? caught.message : 'unknown' });
      return { kind: 'profile-error', message: 'Your profile could not be loaded temporarily. Please retry.' };
    }
  }

  async logout(): Promise<void> {
    authDiag('explicit logout requested');
    if (!supabase) return;
    await clearSupabaseSession('global');
    authDiag('explicit logout completed');
  }

  async updateProfile(userId: string, input: ProfileUpdateInput): Promise<User> {
    if (!supabase) throw new Error('Supabase is not configured.');

    const user = await getAuthorizedProfile();
    if (user.id !== userId) throw new Error('You cannot update another user\'s profile.');

    const changes: Record<string, unknown> = {};
    if (input.fullName) changes.full_name = input.fullName.trim();
    if (input.phone) changes.phone = input.phone.trim();
    if (input.pharmacyName) changes.pharmacy_name = input.pharmacyName.trim();
    if (input.pharmacyAddress) changes.pharmacy_address = input.pharmacyAddress.trim();
    if (input.profilePicture !== undefined) changes.profile_picture = input.profilePicture.trim() || null;

    if (Object.keys(changes).length === 0) {
      throw new Error('No supported profile changes were supplied.');
    }

    const { data, error } = await supabase.rpc('update_my_profile', { p_changes: changes });

    if (error) {
      authDiag('profile update failed', { errorCode: error.code ?? 'DB_ERROR' });
      throw new Error(`Unable to update profile (${error.code ?? 'DB_ERROR'}: ${error.message}).`);
    }

    authDiag('profile update succeeded', { userId });
    const profile = data as Record<string, unknown> | null;
    return {
      ...user,
      fullName: profile?.full_name ? String(profile.full_name) : user.fullName,
      phone: profile?.phone ? String(profile.phone) : user.phone,
      pharmacyName: profile?.pharmacy_name ? String(profile.pharmacy_name) : user.pharmacyName,
      pharmacyAddress: profile?.pharmacy_address ? String(profile.pharmacy_address) : user.pharmacyAddress,
      profilePicture: profile?.profile_picture ? String(profile.profile_picture) : (input.profilePicture ? input.profilePicture : user.profilePicture),
    };
  }

  async changePassword(userId: string, input: PasswordChangeInput): Promise<void> {
    if (!supabase) throw new Error('Supabase is not configured.');

    const user = await getAuthorizedProfile();
    if (user.id !== userId) throw new Error('You cannot change another user\'s password.');
    if (!input.currentPassword || !input.newPassword || !input.confirmPassword) {
      throw new Error('Please complete all password fields.');
    }
    if (!/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(input.newPassword)) {
      throw new Error('New password must be at least 8 characters and include a letter and number.');
    }
    if (input.newPassword !== input.confirmPassword) throw new Error('New passwords do not match.');

    const { error } = await supabase.auth.updateUser({
      password: input.newPassword,
    });

    if (error) {
      authDiag('password update failed', { errorCode: error.code ?? 'AUTH_ERROR' });
      throw new Error(`Unable to change password (${error.code ?? 'AUTH_ERROR'}: ${error.message}).`);
    }

    authDiag('password update succeeded', { userId });
  }

  async getPharmacists(): Promise<User[]> {
    if (!supabase) return [];
    const { data, error } = await supabase
      .from('profiles')
      .select('id,full_name,email,phone,pharmacy_name,pharmacy_address,pharmacy_image_urls,profile_picture,area_id,role,account_status,rejection_reason,created_at')
      .eq('role', 'pharmacist')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((profile) => profileToUser(profile));
  }

  async setPharmacistStatus(userId: string, status: 'approved' | 'rejected' | 'inactive', reason?: string): Promise<User> {
    if (!supabase) throw new Error('Supabase is not configured.');

    const admin = await getAuthorizedProfile();
    if (admin.role !== 'admin') throw new Error('Only an Administrator can change pharmacist status.');

    if (status === 'approved') {
      const { error } = await supabase.rpc('approve_pharmacist', { p_target_id: userId });
      if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    } else if (status === 'rejected') {
      if (!reason?.trim()) throw new Error('A rejection reason is required.');
      const { error } = await supabase.rpc('reject_pharmacist', {
        p_target_id: userId,
        p_reason: reason.trim(),
      });
      if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    } else {
      const { error } = await supabase.rpc('deactivate_pharmacist', { p_target_id: userId });
      if (error) throw new Error(`${error.code ?? 'DB_ERROR'}: ${error.message}`);
    }

    const items = await this.getPharmacists();
    const updated = items.find((item) => item.id === userId);
    if (!updated) throw new Error('Pharmacist status was updated, but the profile could not be refreshed.');
    return updated;
  }
}

export const authService = new AuthService();

function isInvalidRefreshTokenError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  const code = ('code' in error && typeof (error as { code?: unknown }).code === 'string')
    ? String((error as { code: string }).code).toLowerCase()
    : '';
  return code.includes('refresh_token')
    || code.includes('refresh_token_not_found')
    || code === 'invalid_grant'
    || message.includes('invalid refresh token')
    || message.includes('refresh token not found');
}

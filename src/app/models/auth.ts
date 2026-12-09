export type UserRole = 'pharmacist' | 'admin';

export interface User {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  profilePicture?: string;
  pharmacyName?: string;
  pharmacyAddress?: string;
  role: UserRole;
  createdAt: string;
  accountStatus?: PharmacistAccountStatus;
  rejectionReason?: string;
  accountDecisions?: AccountDecision[];
  pharmacyImageUrls?: string[];
  areaId?: string;
  areaName?: string;
  cityName?: string;
  governorateName?: string;
  emailConfirmationRequired?: boolean;
}

export interface AuthAccount {
  user: User;
  passwordHash: string;
}

export type PharmacyRegistrationImage = {
  uri: string;
  name: string;
  mimeType: string;
};

export interface RegistrationInput {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
  pharmacyName?: string;
  pharmacyAddress?: string;
  pharmacyImages?: PharmacyRegistrationImage[];
  areaId?: string;
}

export interface ProfileUpdateInput {
  fullName: string;
  email: string;
  phone: string;
  profilePicture?: string;
  pharmacyName: string;
  pharmacyAddress: string;
}

export interface PasswordChangeInput {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export type PharmacistAccountStatus = 'pending' | 'approved' | 'rejected' | 'inactive';

export interface AccountDecision {
  status: 'approved' | 'rejected' | 'inactive' | 'reactivated';
  reason?: string;
  decidedAt: string;
}

export type ProfileLoadingStatus = 'idle' | 'loading' | 'ready' | 'missing' | 'temporary-error' | 'pending' | 'rejected' | 'inactive';

export type SessionRestoreResult =
  | { kind: 'no-session' }
  | { kind: 'authenticated'; user: User }
  | { kind: 'missing-profile'; message: string }
  | { kind: 'profile-error'; message: string }
  | { kind: 'account-status'; status: 'pending' | 'rejected' | 'inactive'; message: string; rejectionReason?: string }
  | { kind: 'invalid-session'; message: string };

export class AuthSessionInvalidError extends Error {}
export class AuthenticationError extends Error {}
export class RegistrationError extends Error {}
export class ProfileTemporaryError extends Error {}
export class ProfileMissingError extends Error {}
export class ProfileAccountStatusError extends Error {
  constructor(
    public readonly status: 'pending' | 'rejected' | 'inactive',
    message: string,
    public readonly rejectionReason?: string,
  ) {
    super(message);
  }
}

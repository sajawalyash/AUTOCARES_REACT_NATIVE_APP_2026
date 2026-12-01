import { supabase } from './supabase';

export const MIN_PASSWORD_LENGTH = 8;

export type ChangePasswordInput = {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
};

export type ChangePasswordValidationResult = {
  isValid: boolean;
  errors: {
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  };
};

export type ChangePasswordResult = {
  success: boolean;
  error: string | null;
  field?: 'currentPassword' | 'newPassword' | 'confirmPassword';
};

export function validateChangePasswordInput({
  currentPassword,
  newPassword,
  confirmPassword,
}: ChangePasswordInput): ChangePasswordValidationResult {
  const errors: ChangePasswordValidationResult['errors'] = {};

  if (!currentPassword) {
    errors.currentPassword = 'Enter your current password.';
  }

  if (!newPassword) {
    errors.newPassword = 'Enter a new password.';
  } else if (newPassword.length < MIN_PASSWORD_LENGTH) {
    errors.newPassword = `New password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
  } else if (currentPassword && newPassword === currentPassword) {
    errors.newPassword = 'New password must be different from your current password.';
  }

  if (!confirmPassword) {
    errors.confirmPassword = 'Confirm your new password.';
  } else if (newPassword && confirmPassword !== newPassword) {
    errors.confirmPassword = 'New password and confirm password do not match.';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

/**
 * Verifies the authenticated user's current password via Supabase reauthentication
 * and updates the account password using `supabase.auth.updateUser`, preserving
 * the active user session.
 */
export async function changeUserPassword({
  currentPassword,
  newPassword,
}: {
  currentPassword: string;
  newPassword: string;
}): Promise<ChangePasswordResult> {
  try {
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user || !user.email) {
      return {
        success: false,
        error: 'Your session has expired. Please sign in again to change your password.',
      };
    }

    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });

    if (verifyError) {
      const lower = (verifyError.message || '').toLowerCase();
      if (lower.includes('invalid login credentials') || verifyError.status === 400) {
        return {
          success: false,
          error: 'Current password is incorrect. Please check and try again.',
          field: 'currentPassword',
        };
      }
      if (lower.includes('rate limit') || lower.includes('too many') || verifyError.status === 429) {
        return {
          success: false,
          error: 'Too many attempts. Please wait a moment and try again.',
        };
      }
      return {
        success: false,
        error: verifyError.message || 'Unable to verify your current password.',
      };
    }

    const { error: updateError } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (updateError) {
      const lower = (updateError.message || '').toLowerCase();
      if (lower.includes('different from the old password') || lower.includes('same_password')) {
        return {
          success: false,
          error: 'New password must be different from your current password.',
          field: 'newPassword',
        };
      }
      return {
        success: false,
        error: updateError.message || 'Unable to update password. Please try again.',
      };
    }

    return {
      success: true,
      error: null,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Network error while changing password. Please try again.',
    };
  }
}

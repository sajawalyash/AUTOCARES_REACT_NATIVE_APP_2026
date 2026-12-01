import * as Linking from 'expo-linking';

import { supabase } from './supabase';

export type RecoveryProcessResult = {
  status: 'ready' | 'error' | 'ignored';
  error: string | null;
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

/**
 * Returns the app deep-link URL that Supabase should redirect to after
 * verifying a password recovery email link.
 *
 * - Native dev/prod builds (scheme: "autocaresmobile"): autocaresmobile://reset-password
 * - Expo Go: exp://<host>/--/reset-password
 * - Web: <origin>/reset-password
 */
export function getResetPasswordRedirectUrl(): string {
  return Linking.createURL('reset-password');
}

/**
 * Extracts key/value parameters from both the URL query string (?...)
 * and the URL hash fragment (#...), since Supabase implicit auth callbacks
 * return tokens and errors in the hash fragment.
 */
export function parseAuthCallbackParams(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  if (!url) return params;

  try {
    const parsed = new URL(url);

    parsed.searchParams.forEach((value, key) => {
      params[key] = value;
    });

    if (parsed.hash && parsed.hash.length > 1) {
      const hashContent = parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash;
      const hashQueryIndex = hashContent.indexOf('?');
      const rawHashParams = hashQueryIndex >= 0 ? hashContent.slice(hashQueryIndex + 1) : hashContent;
      const hashParams = new URLSearchParams(rawHashParams);
      hashParams.forEach((value, key) => {
        params[key] = value;
      });
    }
  } catch {
    // Fallback parser for custom-scheme edge cases
    const queryStart = url.indexOf('?');
    const hashStart = url.indexOf('#');

    if (queryStart >= 0) {
      const queryEnd = hashStart > queryStart ? hashStart : url.length;
      const searchParams = new URLSearchParams(url.slice(queryStart + 1, queryEnd));
      searchParams.forEach((value, key) => {
        params[key] = value;
      });
    }

    if (hashStart >= 0) {
      const hashParams = new URLSearchParams(url.slice(hashStart + 1));
      hashParams.forEach((value, key) => {
        params[key] = value;
      });
    }
  }

  return params;
}

/**
 * Checks whether an incoming URL is a password recovery callback targeting
 * the reset-password screen or carrying recovery auth parameters.
 */
export function isPasswordRecoveryUrl(url: string): boolean {
  if (!url) return false;

  const params = parseAuthCallbackParams(url);
  if (params.type === 'recovery') {
    return true;
  }

  let targetsResetRoute = false;
  try {
    const parsed = new URL(url);
    const normalizedPath = parsed.pathname.replace(/\/+$/, '');
    targetsResetRoute =
      parsed.hostname === 'reset-password' ||
      normalizedPath === '/reset-password' ||
      normalizedPath.endsWith('/reset-password');
  } catch {
    targetsResetRoute = url.includes('reset-password');
  }

  if (!targetsResetRoute) {
    return false;
  }

  return Boolean(
    params.access_token ||
      params.refresh_token ||
      params.code ||
      params.token_hash ||
      params.error ||
      params.error_code ||
      params.error_description
  );
}

export function formatRecoveryLinkError(params: Record<string, string>, rawMessage?: string): string {
  const code = (params.error_code || '').toLowerCase();
  const desc = (params.error_description || rawMessage || '').trim();
  const combined = `${code} ${desc}`.toLowerCase();

  if (
    code === 'otp_expired' ||
    combined.includes('expired') ||
    combined.includes('invalid') ||
    combined.includes('already been used') ||
    combined.includes('access_denied')
  ) {
    return 'This password reset link is invalid or has expired. Please request a new reset link.';
  }

  if (desc) {
    return desc;
  }

  return 'Unable to verify your password reset link. Please request a new one.';
}

/**
 * Establishes a Supabase recovery session from an incoming deep-link URL.
 * Supports implicit tokens (#access_token & #refresh_token), PKCE (?code=),
 * token_hash OTP (?token_hash=&type=recovery), and Supabase callback errors.
 */
export async function establishRecoverySessionFromUrl(url: string): Promise<RecoveryProcessResult> {
  if (!isPasswordRecoveryUrl(url)) {
    return { status: 'ignored', error: null };
  }

  const params = parseAuthCallbackParams(url);

  if (params.error || params.error_code || params.error_description) {
    return {
      status: 'error',
      error: formatRecoveryLinkError(params),
    };
  }

  try {
    if (params.access_token && params.refresh_token) {
      const { error } = await supabase.auth.setSession({
        access_token: params.access_token,
        refresh_token: params.refresh_token,
      });

      if (error) {
        return {
          status: 'error',
          error: formatRecoveryLinkError(params, error.message),
        };
      }

      return { status: 'ready', error: null };
    }

    if (params.code) {
      const { error } = await supabase.auth.exchangeCodeForSession(params.code);
      if (error) {
        return {
          status: 'error',
          error: formatRecoveryLinkError(params, error.message),
        };
      }

      return { status: 'ready', error: null };
    }

    if (params.token_hash) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: params.token_hash,
        type: 'recovery',
      });

      if (error) {
        return {
          status: 'error',
          error: formatRecoveryLinkError(params, error.message),
        };
      }

      return { status: 'ready', error: null };
    }

    return {
      status: 'error',
      error: 'The password reset link is missing verification details. Please request a new link.',
    };
  } catch (err: any) {
    return {
      status: 'error',
      error: err?.message || 'Unable to verify your password reset link. Please try again.',
    };
  }
}

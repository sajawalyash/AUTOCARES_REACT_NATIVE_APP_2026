import AdminSupportCard from '../../components/admin-support-card';
import { useState } from 'react';
import { Linking, Text } from 'react-native';

import {
  ErrorText,
  Field,
  Label,
  PrimaryButton,
  Screen,
  Subtitle,
  Title,
  Card,
} from '../../components/ui';
import { customAlert } from '../../components/custom-alert';
import { theme } from '../../constants/autocares-theme';
import { getCurrentCoords } from '../../lib/location';
import { replace } from '../../lib/nav';
import { updateProfile } from '../../lib/profiles';
import { createServiceRequest } from '../../lib/requests';
import { normalizePhoneNumber } from '../../lib/whatsapp';
import { useAuth } from '../../providers/auth-provider';

export default function SosScreen() {
  const { user, profile, refreshProfile } = useAuth();
  const [phoneDraft, setPhoneDraft] = useState<string | null>(null);
  const contactPhone = phoneDraft ?? profile?.phone ?? '';
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function sendSos() {
    if (!user) return;
    const trimmedPhone = contactPhone.trim();
    const { isValid, error: phoneErr } = normalizePhoneNumber(trimmedPhone);
    if (!isValid) {
      setError(phoneErr ?? 'Please enter a valid phone number so the mechanic can coordinate with you on WhatsApp.');
      return;
    }
    setLoading(true);
    setError(null);
    if (trimmedPhone !== (profile?.phone ?? '').trim()) {
      await updateProfile(user.id, { phone: trimmedPhone });
      refreshProfile().catch(() => {});
    }
    const loc = await getCurrentCoords();
    if (!loc.coords) {
      setLoading(false);
      setError(loc.error ?? 'Location required for SOS');
      return;
    }
    const { request, error: createError } = await createServiceRequest({
      customer_id: user.id,
      problem_type: 'sos',
      description: 'Emergency SOS roadside request',
      customer_phone: trimmedPhone,
      customer_lat: loc.coords.latitude,
      customer_lng: loc.coords.longitude,
      is_sos: true,
    });
    setLoading(false);
    if (createError || !request) {
      customAlert.error('SOS failed', createError ?? 'Unknown error');
      return;
    }
    replace(`/(customer)/tracking/${request.id}`);
  }

  return (
    <Screen>
      <Title>Emergency SOS</Title>
      <Subtitle>
        Share your location and create an urgent roadside request. Call local emergency services
        if you are in immediate danger.
      </Subtitle>
      <ErrorText message={error} />

      <Card>
        <Text style={{ color: theme.colors.danger, fontWeight: '800', marginBottom: 8 }}>
          Use SOS for urgent roadside situations
        </Text>
        <Text style={{ color: theme.colors.muted, lineHeight: 20 }}>
          This notifies available verified mechanics with your GPS coordinates and contact number.
        </Text>
        <Text style={{ color: theme.colors.blue, fontWeight: '700', marginTop: 8 }}>
          Fixed Diagnosis Fee: Rs. 300 PKR (Pay directly to mechanic in cash).
        </Text>
      </Card>

      <Label>Contact Phone Number (WhatsApp)</Label>
      <Field
        value={contactPhone}
        onChangeText={setPhoneDraft}
        keyboardType="phone-pad"
        placeholder="03001234567"
      />

      <PrimaryButton
        label={loading ? 'Sending SOS…' : 'Send SOS request'}
        onPress={sendSos}
        disabled={loading}
        danger
      />
      <AdminSupportCard role="customer" style={{ marginTop: 12, marginBottom: 12 }} />
      <PrimaryButton
        label="Call emergency (local)"
        onPress={() => Linking.openURL('tel:911')}
        danger
      />
    </Screen>
  );
}

import BluetoothClassic from 'react-native-bluetooth-classic';
import { PermissionsAndroid, Platform, type Permission } from 'react-native';

import {
  formatObdReading,
  initializeElm,
  readObdDashboard,
  type ObdAdapter,
  type ObdDashboard,
} from './obd-protocol';

export type { ObdAdapter, ObdCode, ObdDashboard, ObdReading, ObdReport } from './obd-protocol';
export { formatObdReading };

function assertNativeBluetoothClassic(): void {
  if (!BluetoothClassic || typeof BluetoothClassic.isBluetoothAvailable !== 'function') {
    throw new Error(
      'Native Bluetooth Classic is unavailable in Expo Go. Build and run an AutoCares Android development build to connect to physical OBD-II adapters.'
    );
  }
}

async function ensureBluetoothPermissions(includeDiscovery: boolean): Promise<void> {
  if (Number(Platform.Version) >= 31) {
    const permissions: Permission[] = [PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT];
    if (includeDiscovery && PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN) {
      permissions.push(PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN);
    }

    const results = await PermissionsAndroid.requestMultiple(permissions);
    const connectGranted =
      results[PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT] === PermissionsAndroid.RESULTS.GRANTED;
    if (!connectGranted) {
      throw new Error(
        'Bluetooth permission was denied. Allow Nearby devices access in Android Settings to use the OBD-II adapter.'
      );
    }
    if (
      includeDiscovery &&
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN &&
      results[PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN] !== PermissionsAndroid.RESULTS.GRANTED
    ) {
      throw new Error(
        'Bluetooth scanning permission was denied. Allow Nearby devices access to search for adapters.'
      );
    }
    return;
  }

  if (includeDiscovery && PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION) {
    const locResult = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      {
        title: 'Location access for Bluetooth scan',
        message: 'Android requires Location permission to discover nearby Bluetooth OBD-II adapters.',
        buttonPositive: 'Allow',
        buttonNegative: 'Deny',
      }
    );
    if (locResult !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new Error('Location permission is required on this Android version to scan for Bluetooth devices.');
    }
  }
}

export function getBluetoothSupport(): { supported: boolean; secure: boolean } {
  const available = Boolean(BluetoothClassic && typeof BluetoothClassic.isBluetoothAvailable === 'function');
  return { supported: available, secure: true };
}

export async function listObdAdapters(): Promise<ObdAdapter[]> {
  assertNativeBluetoothClassic();
  await ensureBluetoothPermissions(false);
  if (!(await BluetoothClassic.isBluetoothAvailable())) {
    throw new Error('Bluetooth is not available on this device.');
  }
  if (!(await BluetoothClassic.isBluetoothEnabled())) {
    throw new Error('Turn on Bluetooth and pair your OBD-II adapter in Android Settings first.');
  }
  const devices = await BluetoothClassic.getBondedDevices();
  return devices.map((device) => ({
    id: device.address,
    name: device.name || 'Paired Bluetooth device',
    transport: 'classic',
    paired: true,
  }));
}

export async function discoverObdAdapters(): Promise<ObdAdapter[]> {
  assertNativeBluetoothClassic();
  await ensureBluetoothPermissions(true);
  if (!(await BluetoothClassic.isBluetoothAvailable())) {
    throw new Error('Bluetooth is not available on this device.');
  }
  if (!(await BluetoothClassic.isBluetoothEnabled())) {
    throw new Error('Turn on Bluetooth in Android Settings before scanning for adapters.');
  }

  const byId = new Map<string, ObdAdapter>();
  const bonded = await BluetoothClassic.getBondedDevices();
  for (const device of bonded) {
    byId.set(device.address, {
      id: device.address,
      name: device.name || 'Paired Bluetooth device',
      transport: 'classic',
      paired: true,
    });
  }

  try {
    const discovered = await BluetoothClassic.startDiscovery();
    for (const device of discovered) {
      if (!byId.has(device.address)) {
        byId.set(device.address, {
          id: device.address,
          name: device.name || device.address || 'Bluetooth device',
          transport: 'classic',
          paired: false,
        });
      }
    }
  } finally {
    await BluetoothClassic.cancelDiscovery().catch(() => false);
  }

  return [...byId.values()].sort((a, b) => Number(Boolean(b.paired)) - Number(Boolean(a.paired)));
}

export class ObdConnection {
  readonly deviceName: string;
  private readonly device: Awaited<ReturnType<typeof BluetoothClassic.connectToDevice>>;
  private readonly dataSubscription: ReturnType<
    Awaited<ReturnType<typeof BluetoothClassic.connectToDevice>>['onDataReceived']
  >;
  private readonly disconnectSubscription: ReturnType<typeof BluetoothClassic.onDeviceDisconnected>;
  private responseBuffer = '';
  private waiting: ((value: string) => void) | null = null;
  private rejectWaiting: ((error: Error) => void) | null = null;
  private disconnected: (() => void) | null = null;
  private locked = false;

  private constructor(
    device: Awaited<ReturnType<typeof BluetoothClassic.connectToDevice>>,
    onDisconnected: () => void
  ) {
    this.device = device;
    this.deviceName = device.name || 'OBD-II adapter';
    this.disconnected = onDisconnected;
    this.dataSubscription = device.onDataReceived((event) => {
      this.responseBuffer += `${event.data}>`;
      this.waiting?.(this.responseBuffer);
      this.waiting = null;
    });
    this.disconnectSubscription = BluetoothClassic.onDeviceDisconnected((event) => {
      if (event.device.address === device.address) {
        this.rejectWaiting?.(new Error('OBD-II adapter disconnected.'));
        this.disconnected?.();
      }
    });
  }

  static async connect(onDisconnected: () => void, adapterId?: string): Promise<ObdConnection> {
    assertNativeBluetoothClassic();
    if (!adapterId) throw new Error('Select a paired Bluetooth adapter before connecting.');
    await ensureBluetoothPermissions(false);
    if (!(await BluetoothClassic.isBluetoothEnabled())) {
      throw new Error('Turn on Bluetooth in Android Settings before connecting.');
    }
    const device = await BluetoothClassic.connectToDevice(adapterId, { delimiter: '>' });
    if (!(await device.isConnected())) {
      throw new Error('Could not establish a Bluetooth serial connection to this device.');
    }
    const connection = new ObdConnection(device, onDisconnected);
    try {
      await initializeElm((command) => connection.exchange(command));
    } catch (error) {
      connection.disconnect();
      throw error;
    }
    return connection;
  }

  disconnect() {
    this.disconnected = null;
    this.rejectWaiting?.(new Error('OBD-II adapter disconnected.'));
    this.dataSubscription.remove();
    this.disconnectSubscription.remove();
    void this.device.disconnect();
  }

  async readDashboard(): Promise<ObdDashboard> {
    if (this.locked) throw new Error('A diagnostic request is already in progress.');
    this.locked = true;
    try {
      return await readObdDashboard((command) => this.exchange(command));
    } finally {
      this.locked = false;
    }
  }

  private async exchange(command: string): Promise<string> {
    if (!(await this.device.isConnected())) throw new Error('OBD-II adapter disconnected.');
    this.responseBuffer = '';
    const response = new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.waiting = null;
        this.rejectWaiting = null;
        reject(new Error(`Adapter timed out while processing ${command}.`));
      }, 5000);
      this.waiting = (value) => {
        clearTimeout(timeout);
        this.rejectWaiting = null;
        resolve(value);
      };
      this.rejectWaiting = (error) => {
        clearTimeout(timeout);
        this.waiting = null;
        this.rejectWaiting = null;
        reject(error);
      };
    });
    try {
      if (!(await this.device.write(`${command}\r`))) {
        throw new Error('The OBD-II adapter rejected the diagnostic command.');
      }
      return await response;
    } catch (error) {
      this.waiting = null;
      this.rejectWaiting = null;
      throw error;
    }
  }
}

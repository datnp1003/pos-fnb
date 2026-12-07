"use client";

import { useI18n } from "@/i18n/context";
import { useState, useEffect, useCallback, useRef } from "react";

type BTCharacteristic = {
  writeValueWithoutResponse(value: BufferSource): Promise<void>;
};
type BTService = {
  getCharacteristic(characteristic: string): Promise<BTCharacteristic>;
};
type BTServer = {
  connect(): Promise<BTServer>;
  getPrimaryService(service: string): Promise<BTService>;
  disconnect(): void;
};
type BTDevice = {
  gatt: BTServer | null;
  addEventListener(type: "gattserverdisconnected", listener: () => void): void;
};
type BluetoothApi = {
  requestDevice(options: { acceptAllDevices: true; optionalServices: string[] }): Promise<BTDevice>;
};
type NavigatorWithBluetooth = Navigator & { bluetooth?: BluetoothApi };

const SPP_SERVICE = "00001101-0000-1000-8000-00805f9b34fb";

interface BluetoothPrinterState {
  device: BTDevice | null;
  connected: boolean;
  connecting: boolean;
  error: string | null;
}

let cachedDevice: BTDevice | null = null;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function hasErrorName(error: unknown, name: string): boolean {
  return typeof error === "object" && error !== null && "name" in error && error.name === name;
}

export function useBluetoothPrinter() {
  const { t } = useI18n();
  const [state, setState] = useState<BluetoothPrinterState>({
    device: cachedDevice,
    connected: false,
    connecting: false,
    error: null,
  });
  const serverRef = useRef<BTServer | null>(null);
  const charRef = useRef<BTCharacteristic | null>(null);

  const reconnect = useCallback(async (device: BTDevice) => {
    const gatt = device.gatt;
    if (!gatt) {
      setState({ device, connected: false, connecting: false, error: t.settings.bluetoothNotSupported });
      return;
    }

    setState(current => ({ ...current, connecting: true, error: null }));
    try {
      const server = await gatt.connect();
      const service = await server.getPrimaryService(SPP_SERVICE);
      const characteristic = await service.getCharacteristic(SPP_SERVICE);
      serverRef.current = server;
      charRef.current = characteristic;
      setState({ device, connected: true, connecting: false, error: null });
    } catch (error) {
      setState({ device, connected: false, connecting: false, error: errorMessage(error) });
    }
  }, [t.settings.bluetoothNotSupported]);

  useEffect(() => {
    if (cachedDevice) void reconnect(cachedDevice);
  }, [reconnect]);

  const connect = useCallback(async () => {
    const bluetooth = (navigator as NavigatorWithBluetooth).bluetooth;
    if (!bluetooth) {
      setState(current => ({ ...current, error: t.settings.bluetoothNotSupported }));
      return;
    }

    setState(current => ({ ...current, connecting: true, error: null }));
    try {
      const device = await bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: [SPP_SERVICE],
      });

      cachedDevice = device;
      device.addEventListener("gattserverdisconnected", () => {
        setState(current => ({ ...current, connected: false }));
        serverRef.current = null;
        charRef.current = null;
      });

      await reconnect(device);
    } catch (error) {
      if (hasErrorName(error, "NotFoundError")) {
        setState(current => ({ ...current, connecting: false, error: null }));
      } else {
        setState(current => ({ ...current, connecting: false, error: errorMessage(error) }));
      }
    }
  }, [reconnect, t.settings.bluetoothNotSupported]);

  const print = useCallback(async (text: string): Promise<boolean> => {
    if (!charRef.current && cachedDevice?.gatt) {
      await reconnect(cachedDevice);
    }

    const characteristic = charRef.current;
    if (!characteristic) {
      setState(current => ({ ...current, error: t.settings.bluetoothNotConnected }));
      return false;
    }

    try {
      const data = new TextEncoder().encode(text);
      const chunkSize = 200;
      for (let index = 0; index < data.length; index += chunkSize) {
        await characteristic.writeValueWithoutResponse(data.slice(index, index + chunkSize));
      }
      return true;
    } catch (error) {
      setState(current => ({ ...current, error: t.settings.bluetoothPrintError + errorMessage(error) }));
      return false;
    }
  }, [reconnect, t.settings.bluetoothNotConnected, t.settings.bluetoothPrintError]);

  const disconnect = useCallback(() => {
    serverRef.current?.disconnect();
    serverRef.current = null;
    charRef.current = null;
    cachedDevice = null;
    setState({ device: null, connected: false, connecting: false, error: null });
  }, []);

  return { ...state, connect, print, disconnect };
}

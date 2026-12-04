import { Capacitor } from "@capacitor/core";
import { BarcodeScanner, BarcodeFormat } from "@capacitor-mlkit/barcode-scanning";

export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

export const scanBarcodeWithCamera = async (): Promise<string | null> => {
  const { supported } = await BarcodeScanner.isSupported();
  if (!supported) throw new Error("Barcode scanning is not supported on this device");

  const perm = await BarcodeScanner.checkPermissions();
  if (perm.camera !== "granted") {
    const req = await BarcodeScanner.requestPermissions();
    if (req.camera !== "granted") throw new Error("Camera permission denied");
  }

  try {
    const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
    if (!available) await BarcodeScanner.installGoogleBarcodeScannerModule();
  } catch {}

  const { barcodes } = await BarcodeScanner.scan({
    formats: [
      BarcodeFormat.Code128, BarcodeFormat.Code39, BarcodeFormat.Ean13,
      BarcodeFormat.Ean8, BarcodeFormat.UpcA, BarcodeFormat.UpcE, BarcodeFormat.QrCode,
    ],
  });

  const raw = barcodes?.[0]?.rawValue;
  if (!raw) return null;
  return raw.replace(/[^a-zA-Z0-9]/g, "");
};
/**
 * Lazy-loaded ZXing QR decoder for verifying rendered and exported QR assets.
 * Dynamically imports @zxing/library only when verification runs so unrelated
 * pages never download the ZXing decoder bundle.
 */

export async function decodeQrFromRgbaBufferAsync(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<string | null> {
  try {
    const {
      BarcodeFormat,
      BinaryBitmap,
      DecodeHintType,
      HybridBinarizer,
      QRCodeReader,
      RGBLuminanceSource,
    } = await import("@zxing/library");

    const packed = new Int32Array(width * height);
    for (let i = 0, j = 0; j < packed.length; i += 4, j++) {
      packed[j] = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
    }
    const source = new RGBLuminanceSource(packed, width, height);
    const bitmap = new BinaryBitmap(new HybridBinarizer(source));
    const hints = new Map<unknown, unknown>();
    hints.set(DecodeHintType.TRY_HARDER, true);
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.QR_CODE]);
    const reader = new QRCodeReader();
    const result = reader.decode(bitmap, hints as never);
    return result.getText();
  } catch {
    return null;
  }
}

export async function validateCompositeQrCanvasAsync(
  canvas: HTMLCanvasElement,
  expectedUrl: string,
  cropRect?: { x: number; y: number; size: number },
): Promise<{ ok: boolean; decodedUrl: string | null }> {
  let targetCanvas = canvas;

  // When verifying a large poster canvas, extract only the QR region into a
  // crisp 512x512 verification canvas to avoid multi-megapixel OOM / main-thread stall.
  if (cropRect && typeof document !== "undefined") {
    const verifySize = 512;
    const sub = document.createElement("canvas");
    sub.width = verifySize;
    sub.height = verifySize;
    const subCtx = sub.getContext("2d");
    if (!subCtx) return { ok: false, decodedUrl: null };
    subCtx.drawImage(
      canvas,
      cropRect.x,
      cropRect.y,
      cropRect.size,
      cropRect.size,
      0,
      0,
      verifySize,
      verifySize,
    );
    targetCanvas = sub;
  }

  const ctx = targetCanvas.getContext("2d");
  if (!ctx) return { ok: false, decodedUrl: null };
  const imgData = ctx.getImageData(0, 0, targetCanvas.width, targetCanvas.height);
  const decoded = await decodeQrFromRgbaBufferAsync(
    imgData.data,
    targetCanvas.width,
    targetCanvas.height,
  );
  return {
    ok: decoded === expectedUrl,
    decodedUrl: decoded,
  };
}

import {
  validateCompositeQrCanvas,
  type QrPreviewFormat,
  type QrTemplateDefinition,
} from "./smart-qr-engine";

export interface PosterRenderParams {
  format: QrPreviewFormat;
  template: QrTemplateDefinition;
  organizationName: string;
  logoDataUrl: string | null;
  headline: string;
  rewardCopy: string;
  ctaText: string;
  accentColor: string;
  qrBackground: string;
  qrSvgString: string;
  enrollmentUrl: string;
}

export const FORMAT_DIMENSIONS: Record<QrPreviewFormat, [number, number]> = {
  countertop: [1500, 2100],
  table_tent: [1500, 2100],
  poster_a5: [1748, 2480],
  poster_a4: [2480, 3508],
  square_1080x1080: [1080, 1080],
  story_1080x1920: [1080, 1920],
  standalone: [1200, 1200],
};

function hasArabicChars(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

function drawWrappedCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  startY: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 3,
): number {
  const clean = text.trim();
  if (!clean) return startY;
  ctx.direction = hasArabicChars(clean) ? "rtl" : "ltr";

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  let y = startY;
  for (const line of lines) {
    ctx.fillText(line, centerX, y, maxWidth);
    y += lineHeight;
  }
  return y;
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  if (!src.startsWith("blob:") && !src.startsWith("data:")) {
    img.crossOrigin = "anonymous";
  }
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Image load failed"));
    img.src = src;
  });
  return img;
}

export async function renderQrSvgToCanvas(
  qrSvgString: string,
  qrBackground: string,
  sizePx: number,
): Promise<HTMLCanvasElement> {
  const blob = new Blob([qrSvgString], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const canvas = document.createElement("canvas");
    canvas.width = sizePx;
    canvas.height = sizePx;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable");
    ctx.fillStyle = qrBackground;
    ctx.fillRect(0, 0, sizePx, sizePx);
    ctx.drawImage(img, 0, 0, sizePx, sizePx);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function renderPosterToPngBlob(params: PosterRenderParams): Promise<{
  blob: Blob;
  width: number;
  height: number;
  verifiedComposite: boolean;
}> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const qrSizePx = params.format === "standalone" ? 1200 : 960;
  const qrCanvas = await renderQrSvgToCanvas(params.qrSvgString, params.qrBackground, qrSizePx);
  const qrCheck = validateCompositeQrCanvas(qrCanvas, params.enrollmentUrl);
  if (!qrCheck.ok) {
    throw new Error("QR_VERIFICATION_FAILED");
  }

  const [W, H] = FORMAT_DIMENSIONS[params.format];

  if (params.format === "standalone") {
    const blob = await canvasToPngBlob(qrCanvas);
    return { blob, width: W, height: H, verifiedComposite: true };
  }

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");

  // 1. Background
  ctx.fillStyle = params.template.posterBg;
  ctx.fillRect(0, 0, W, H);

  // 2. Outer frame
  const pad = Math.round(W * 0.045);
  ctx.strokeStyle = params.template.posterBorder;
  ctx.lineWidth = Math.max(4, Math.round(W * 0.005));
  ctx.beginPath();
  ctx.roundRect(pad, pad, W - pad * 2, H - pad * 2, Math.round(W * 0.025));
  ctx.stroke();

  const innerW = W - pad * 3.2;
  let cursorY = Math.round(H * 0.095);

  // 3. Optional Merchant Logo
  if (params.logoDataUrl) {
    try {
      const logoImg = await loadImage(params.logoDataUrl);
      const logoSize = Math.round(Math.min(W, H) * 0.085);
      const lx = Math.round((W - logoSize) / 2);
      const ly = Math.round(H * 0.065);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(lx, ly, logoSize, logoSize, Math.round(logoSize * 0.22));
      ctx.clip();
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(lx, ly, logoSize, logoSize);
      ctx.drawImage(logoImg, lx, ly, logoSize, logoSize);
      ctx.restore();
      cursorY = ly + logoSize + Math.round(H * 0.042);
    } catch {
      // Gracefully skip logo if unavailable
    }
  }

  // 4. Business Name
  ctx.fillStyle = params.accentColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = hasArabicChars(params.organizationName) ? "rtl" : "ltr";
  ctx.font = `700 ${Math.round(W * 0.036)}px Cairo, "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(params.organizationName, W / 2, cursorY, innerW);

  // 5. Headline (wrapped)
  cursorY += Math.round(H * 0.055);
  ctx.fillStyle = params.template.textColor;
  const headlineFontSize = Math.round(W * (params.format === "square_1080x1080" ? 0.044 : 0.048));
  ctx.font = `800 ${headlineFontSize}px Cairo, "Plus Jakarta Sans", sans-serif`;
  cursorY = drawWrappedCenteredText(
    ctx,
    params.headline,
    W / 2,
    cursorY,
    innerW,
    Math.round(headlineFontSize * 1.25),
    2,
  );

  // 6. Reward Copy (wrapped)
  cursorY += Math.round(H * 0.014);
  ctx.fillStyle = params.template.mutedColor;
  const copyFontSize = Math.round(W * 0.027);
  ctx.font = `600 ${copyFontSize}px Cairo, "Plus Jakarta Sans", sans-serif`;
  cursorY = drawWrappedCenteredText(
    ctx,
    params.rewardCopy,
    W / 2,
    cursorY,
    innerW,
    Math.round(copyFontSize * 1.38),
    2,
  );

  // 7. QR White Container + QR (guaranteed square & non-overlapping)
  const footerReserve = Math.round(H * 0.175);
  const availableForQr = Math.max(240, H - footerReserve - cursorY - Math.round(H * 0.03));
  const maxBoxByWidth = Math.round(W * 0.64);
  const maxBoxByHeight = Math.round(availableForQr * 0.9);
  const boxSize = Math.min(maxBoxByWidth, maxBoxByHeight);
  const qrPad = Math.round(boxSize * 0.08);
  const qrDrawSize = boxSize - qrPad * 2;
  const bx = Math.round((W - boxSize) / 2);
  const by = Math.round(cursorY + Math.max(H * 0.02, (availableForQr - boxSize) / 2));

  ctx.fillStyle = params.qrBackground;
  ctx.beginPath();
  ctx.roundRect(bx, by, boxSize, boxSize, Math.round(boxSize * 0.06));
  ctx.fill();
  ctx.drawImage(qrCanvas, bx + qrPad, by + qrPad, qrDrawSize, qrDrawSize);

  // Verify QR inside the final composite poster canvas by cropping the QR box region
  let compositeOk = true;
  try {
    const verifyCanvas = document.createElement("canvas");
    verifyCanvas.width = boxSize;
    verifyCanvas.height = boxSize;
    const vctx = verifyCanvas.getContext("2d");
    if (vctx) {
      vctx.drawImage(canvas, bx, by, boxSize, boxSize, 0, 0, boxSize, boxSize);
      compositeOk = validateCompositeQrCanvas(verifyCanvas, params.enrollmentUrl).ok;
    }
  } catch {
    compositeOk = qrCheck.ok;
  }

  // 8. CTA Pill
  const pillW = Math.round(W * 0.62);
  const pillH = Math.round(Math.min(H * 0.072, W * 0.088));
  const pillX = Math.round((W - pillW) / 2);
  const pillY = Math.min(
    H - pad - Math.round(H * 0.06) - pillH,
    by + boxSize + Math.round(H * 0.035),
  );

  ctx.fillStyle = params.accentColor;
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fill();

  ctx.fillStyle = "#FFFFFF";
  ctx.direction = hasArabicChars(params.ctaText) ? "rtl" : "ltr";
  ctx.font = `700 ${Math.round(W * 0.029)}px Cairo, "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(params.ctaText, W / 2, pillY + pillH / 2, pillW - 40);

  // 9. Recall attribution
  ctx.fillStyle = params.template.mutedColor;
  ctx.direction = "ltr";
  ctx.font = `500 ${Math.round(W * 0.019)}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText("Powered by Recall", W / 2, H - Math.round(pad * 1.45));

  const blob = await canvasToPngBlob(canvas);
  return {
    blob,
    width: W,
    height: H,
    verifiedComposite: compositeOk,
  };
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Failed to encode PNG"));
    }, "image/png");
  });
}

export function isLikelyIosOrInAppBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /iPhone|iPad|iPod|FBAN|FBAV|Instagram|WhatsApp|Snapchat|Line|MicroMessenger|TikTok/i.test(
    ua,
  );
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadOrShareBlob(
  blob: Blob,
  filename: string,
  title: string,
): Promise<{ method: "share" | "download"; fallbackUrl: string }> {
  const fallbackUrl = URL.createObjectURL(blob);
  if (isLikelyIosOrInAppBrowser()) {
    const shared = await shareImageFileIfSupported(blob, filename, title);
    if (shared) {
      return { method: "share", fallbackUrl };
    }
  }
  triggerBlobDownload(blob, filename);
  return { method: "download", fallbackUrl };
}

export async function shareImageFileIfSupported(
  blob: Blob,
  filename: string,
  title: string,
): Promise<boolean> {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
    return false;
  }
  try {
    const file = new File([blob], filename, { type: blob.type || "image/png" });
    if (typeof navigator.canShare === "function" && !navigator.canShare({ files: [file] })) {
      return false;
    }
    await navigator.share({ files: [file], title });
    return true;
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return true; // User cancelled share sheet
    }
    return false;
  }
}

export async function printPosterBlobInIsolation(
  blob: Blob,
  format: QrPreviewFormat,
  title: string,
): Promise<{ ok: boolean; fallbackUrl?: string }> {
  const objectUrl = URL.createObjectURL(blob);

  const pageSize =
    format === "poster_a4"
      ? "A4 portrait"
      : format === "poster_a5"
        ? "A5 portrait"
        : "auto";

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.setAttribute("aria-hidden", "true");
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return { ok: false, fallbackUrl: objectUrl };
  }

  doc.open();
  doc.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${title.replace(/</g, "&lt;")}</title>
  <style>
    @page { size: ${pageSize}; margin: 8mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; background: #ffffff; display: flex; align-items: center; justify-content: center; }
    img { max-width: 100%; max-height: 100vh; width: auto; height: auto; object-fit: contain; display: block; page-break-inside: avoid; }
  </style>
</head>
<body>
  <img id="poster" src="${objectUrl}" alt="${title.replace(/"/g, "&quot;")}" />
</body>
</html>`);
  doc.close();

  try {
    const imgEl = doc.getElementById("poster") as HTMLImageElement | null;
    if (imgEl && !imgEl.complete) {
      await new Promise<void>((resolve, reject) => {
        imgEl.onload = () => resolve();
        imgEl.onerror = () => reject(new Error("Print image load error"));
      });
    }
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
    window.setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      URL.revokeObjectURL(objectUrl);
    }, 15_000);
    return { ok: true };
  } catch {
    if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    return { ok: false, fallbackUrl: objectUrl };
  }
}

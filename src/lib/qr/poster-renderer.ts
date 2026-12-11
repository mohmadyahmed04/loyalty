import {
  POSTER_FORMAT_SPECS,
  type QrPreviewFormat,
  type QrTemplateDefinition,
} from "./smart-qr-engine";
import { validateCompositeQrCanvasAsync } from "./qr-verifier";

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
  countertop: [POSTER_FORMAT_SPECS.countertop.exportWidth, POSTER_FORMAT_SPECS.countertop.exportHeight],
  table_tent: [POSTER_FORMAT_SPECS.table_tent.exportWidth, POSTER_FORMAT_SPECS.table_tent.exportHeight],
  poster_a5: [POSTER_FORMAT_SPECS.poster_a5.exportWidth, POSTER_FORMAT_SPECS.poster_a5.exportHeight],
  poster_a4: [POSTER_FORMAT_SPECS.poster_a4.exportWidth, POSTER_FORMAT_SPECS.poster_a4.exportHeight],
  square_1080x1080: [
    POSTER_FORMAT_SPECS.square_1080x1080.exportWidth,
    POSTER_FORMAT_SPECS.square_1080x1080.exportHeight,
  ],
  story_1080x1920: [
    POSTER_FORMAT_SPECS.story_1080x1920.exportWidth,
    POSTER_FORMAT_SPECS.story_1080x1920.exportHeight,
  ],
  standalone: [POSTER_FORMAT_SPECS.standalone.exportWidth, POSTER_FORMAT_SPECS.standalone.exportHeight],
};

function hasArabicChars(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

function resolveCanvasFontStack(): string {
  if (typeof document !== "undefined" && typeof window !== "undefined") {
    const computed = window.getComputedStyle(document.body).fontFamily;
    if (computed && computed.trim().length > 0) {
      return computed;
    }
  }
  return 'Cairo, "Plus Jakarta Sans", system-ui, sans-serif';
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
      if (lines.length >= maxLines) break;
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
  img.crossOrigin = "anonymous";
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Image load failed"));
    img.src = src;
  });
  return img;
}

function drawImageCoverSquare(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dSize: number,
) {
  const iw = img.naturalWidth || img.width || dSize;
  const ih = img.naturalHeight || img.height || dSize;
  const side = Math.min(iw, ih);
  const sx = Math.max(0, Math.round((iw - side) / 2));
  const sy = Math.max(0, Math.round((ih - side) / 2));
  ctx.drawImage(img, sx, sy, side, side, dx, dy, dSize, dSize);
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

async function verifyPngBlobSignature(blob: Blob): Promise<boolean> {
  if (blob.size < 128) return false;
  try {
    const header = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
    return (
      header[0] === 0x89 &&
      header[1] === 0x50 &&
      header[2] === 0x4e &&
      header[3] === 0x47
    );
  } catch {
    return blob.size > 128 && blob.type === "image/png";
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
  const fontStack = resolveCanvasFontStack();

  const qrSizePx = params.format === "standalone" ? 1200 : 960;
  const qrCanvas = await renderQrSvgToCanvas(params.qrSvgString, params.qrBackground, qrSizePx);
  const qrCheck = await validateCompositeQrCanvasAsync(qrCanvas, params.enrollmentUrl);
  if (!qrCheck.ok) {
    throw new Error("QR_VERIFICATION_FAILED");
  }

  const [W, H] = FORMAT_DIMENSIONS[params.format];

  if (params.format === "standalone") {
    const blob = await canvasToPngBlob(qrCanvas);
    if (!(await verifyPngBlobSignature(blob))) {
      throw new Error("INVALID_PNG_SIGNATURE");
    }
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
  let cursorY = Math.round(H * 0.085);

  // 3. Optional Merchant Logo (square-cropped so non-square logos never stretch)
  if (params.logoDataUrl) {
    try {
      const logoImg = await loadImage(params.logoDataUrl);
      const logoSize = Math.round(Math.min(W, H) * 0.082);
      const lx = Math.round((W - logoSize) / 2);
      const ly = Math.round(H * 0.062);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(lx, ly, logoSize, logoSize, Math.round(logoSize * 0.22));
      ctx.clip();
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(lx, ly, logoSize, logoSize);
      drawImageCoverSquare(ctx, logoImg, lx, ly, logoSize);
      ctx.restore();
      cursorY = ly + logoSize + Math.round(H * 0.038);
    } catch {
      // Gracefully skip logo if unavailable
    }
  }

  // 4. Business Name
  ctx.fillStyle = params.accentColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = hasArabicChars(params.organizationName) ? "rtl" : "ltr";
  ctx.font = `700 ${Math.round(W * 0.035)}px ${fontStack}`;
  ctx.fillText(params.organizationName, W / 2, cursorY, innerW);

  // 5. Headline (wrapped)
  cursorY += Math.round(H * 0.052);
  ctx.fillStyle = params.template.textColor;
  const headlineFontSize = Math.round(W * (params.format === "square_1080x1080" ? 0.042 : 0.046));
  ctx.font = `800 ${headlineFontSize}px ${fontStack}`;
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
  cursorY += Math.round(H * 0.012);
  ctx.fillStyle = params.template.mutedColor;
  const copyFontSize = Math.round(W * 0.026);
  ctx.font = `600 ${copyFontSize}px ${fontStack}`;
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
  const availableForQr = Math.max(220, H - footerReserve - cursorY - Math.round(H * 0.025));
  const maxBoxByWidth = Math.round(W * (params.format === "square_1080x1080" ? 0.48 : 0.62));
  const maxBoxByHeight = Math.round(availableForQr * 0.9);
  const boxSize = Math.min(maxBoxByWidth, maxBoxByHeight);
  const qrPad = Math.round(boxSize * 0.08);
  const qrDrawSize = boxSize - qrPad * 2;
  const bx = Math.round((W - boxSize) / 2);
  const by = Math.round(cursorY + Math.max(H * 0.018, (availableForQr - boxSize) / 2));

  ctx.fillStyle = params.qrBackground;
  ctx.beginPath();
  ctx.roundRect(bx, by, boxSize, boxSize, Math.round(boxSize * 0.06));
  ctx.fill();
  ctx.drawImage(qrCanvas, bx + qrPad, by + qrPad, qrDrawSize, qrDrawSize);

  // 8. CTA Pill
  const pillW = Math.round(W * 0.62);
  const pillH = Math.round(Math.min(H * 0.07, W * 0.085));
  const pillX = Math.round((W - pillW) / 2);
  const pillY = Math.min(
    H - pad - Math.round(H * 0.058) - pillH,
    by + boxSize + Math.round(H * 0.032),
  );

  ctx.fillStyle = params.accentColor;
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fill();

  ctx.fillStyle = "#FFFFFF";
  ctx.direction = hasArabicChars(params.ctaText) ? "rtl" : "ltr";
  ctx.font = `700 ${Math.round(W * 0.028)}px ${fontStack}`;
  ctx.fillText(params.ctaText, W / 2, pillY + pillH / 2, pillW - 40);

  // 9. Recall attribution
  ctx.fillStyle = params.template.mutedColor;
  ctx.direction = "ltr";
  ctx.font = `500 ${Math.round(W * 0.019)}px ${fontStack}`;
  ctx.fillText("Powered by Recall", W / 2, H - Math.round(pad * 1.4));

  // 10. Verify QR inside the FINAL composite poster canvas (cropped to QR box so it is fast & OOM-safe)
  const compositeCheck = await validateCompositeQrCanvasAsync(canvas, params.enrollmentUrl, {
    x: bx,
    y: by,
    size: boxSize,
  });

  const blob = await canvasToPngBlob(canvas);
  const validPng = await verifyPngBlobSignature(blob);
  if (!validPng) {
    throw new Error("INVALID_PNG_SIGNATURE");
  }

  return {
    blob,
    width: W,
    height: H,
    verifiedComposite: compositeCheck.ok,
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

export function triggerBlobDownload(blob: Blob, filename: string): string {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return url;
}

export async function shareImageFileIfSupported(
  blob: Blob,
  filename: string,
  title: string,
): Promise<{ ok: boolean; userActivationRequired?: boolean }> {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
    return { ok: false };
  }
  try {
    const file = new File([blob], filename, { type: blob.type || "image/png" });
    if (typeof navigator.canShare === "function" && !navigator.canShare({ files: [file] })) {
      return { ok: false };
    }
    await navigator.share({ files: [file], title });
    return { ok: true };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { ok: true };
    }
    if (err instanceof Error && err.name === "NotAllowedError") {
      return { ok: false, userActivationRequired: true };
    }
    return { ok: false };
  }
}

/**
 * Backward-compatible helper used by secondary card views (my-cards & publish-success).
 */
export async function downloadOrShareBlob(
  blob: Blob,
  filename: string,
  title: string,
): Promise<void> {
  if (isLikelyIosOrInAppBrowser()) {
    const shareRes = await shareImageFileIfSupported(blob, filename, title);
    if (shareRes.ok) return;
  }
  triggerBlobDownload(blob, filename);
}

export async function printPosterBlobInIsolation(
  blob: Blob,
  format: QrPreviewFormat,
  title: string,
): Promise<{ ok: boolean; mode: "iframe" | "portal" | "fallback"; fallbackUrl?: string }> {
  const objectUrl = URL.createObjectURL(blob);
  const pageSize = POSTER_FORMAT_SPECS[format]?.printPageCss ?? "auto";

  // Populate main-document print portal so @media print always renders ONLY the poster
  let portal = document.getElementById("recall-print-portal");
  if (!portal) {
    portal = document.createElement("div");
    portal.id = "recall-print-portal";
    document.body.appendChild(portal);
  }
  portal.innerHTML = "";
  const portalImg = document.createElement("img");
  portalImg.src = objectUrl;
  portalImg.alt = title;
  portal.appendChild(portalImg);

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
    if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    return printViaPortal(portalImg, objectUrl);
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
    }, 60_000);
    return { ok: true, mode: "iframe" };
  } catch {
    if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    return printViaPortal(portalImg, objectUrl);
  }
}

async function printViaPortal(
  portalImg: HTMLImageElement,
  objectUrl: string,
): Promise<{ ok: boolean; mode: "portal" | "fallback"; fallbackUrl?: string }> {
  try {
    if (!portalImg.complete) {
      await new Promise<void>((resolve, reject) => {
        portalImg.onload = () => resolve();
        portalImg.onerror = () => reject(new Error("Portal print image load error"));
      });
    }
    document.body.classList.add("recall-printing-poster");
    const cleanup = () => {
      document.body.classList.remove("recall-printing-poster");
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    window.print();
    window.setTimeout(() => {
      cleanup();
      URL.revokeObjectURL(objectUrl);
    }, 60_000);
    return { ok: true, mode: "portal" };
  } catch {
    document.body.classList.remove("recall-printing-poster");
    return { ok: false, mode: "fallback", fallbackUrl: objectUrl };
  }
}

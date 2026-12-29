import { GameHUDData } from './types';

/**
 * Generates a stylized Nigerian POS / Bank Transfer Thermal Receipt PNG on an offscreen Canvas
 * ready for one-tap sharing to WhatsApp / X (via Web Share API) or instant PNG download.
 */
export function renderPosReceiptCanvas(hud: GameHUDData): HTMLCanvasElement {
  const W = 620;
  const H = 1000;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Pure transparent canvas — ONLY the torn thermal paper receipt slip (zero outer container box!)
  ctx.clearRect(0, 0, W, H);

  // 1. Thermal Paper Slip with Organic Torn Jagged Top/Bottom + Gently Curled/Bendy Sides
  const slipX = 24;
  const slipY = 18;
  const slipW = W - 48;
  const slipH = H - 36;
  const toothW = 20;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
  ctx.shadowBlur = 20;
  ctx.shadowOffsetY = 8;

  ctx.beginPath();
  ctx.moveTo(slipX, slipY + 14);
  // Top jagged torn edge
  let idx = 0;
  for (let x = slipX; x < slipX + slipW; x += toothW) {
    const peak = slipY + ((idx * 7) % 5);
    const valley = slipY + 12 + ((idx * 5) % 4);
    ctx.lineTo(x + toothW * 0.5, peak);
    ctx.lineTo(Math.min(slipX + slipW, x + toothW), valley);
    idx++;
  }
  // Right organic curled/wavy paper side
  ctx.bezierCurveTo(
    slipX + slipW + 12,
    slipY + slipH * 0.26,
    slipX + slipW - 14,
    slipY + slipH * 0.56,
    slipX + slipW + 6,
    slipY + slipH * 0.8
  );
  ctx.quadraticCurveTo(
    slipX + slipW + 10,
    slipY + slipH * 0.91,
    slipX + slipW,
    slipY + slipH - 14
  );
  // Bottom jagged torn edge
  idx = 0;
  for (let x = slipX + slipW; x > slipX; x -= toothW) {
    const peak = slipY + slipH - ((idx * 7) % 5);
    const valley = slipY + slipH - 12 - ((idx * 5) % 4);
    ctx.lineTo(x - toothW * 0.5, peak);
    ctx.lineTo(Math.max(slipX, x - toothW), valley);
    idx++;
  }
  // Left organic curled/wavy paper side
  ctx.bezierCurveTo(
    slipX - 11,
    slipY + slipH * 0.74,
    slipX + 14,
    slipY + slipH * 0.46,
    slipX - 7,
    slipY + slipH * 0.22
  );
  ctx.quadraticCurveTo(
    slipX - 9,
    slipY + slipH * 0.1,
    slipX,
    slipY + 14
  );
  ctx.closePath();

  const paperGrad = ctx.createLinearGradient(slipX, slipY, slipX, slipY + slipH);
  paperGrad.addColorStop(0, '#F5EFE2');
  paperGrad.addColorStop(0.2, '#FCF9F2');
  paperGrad.addColorStop(0.48, '#F2EBDC');
  paperGrad.addColorStop(0.75, '#FAF6EB');
  paperGrad.addColorStop(1, '#EBE2CE');
  ctx.fillStyle = paperGrad;
  ctx.fill();
  ctx.restore();

  // Subtle thermal paper grain
  for (let i = 0; i < 650; i++) {
    const gx = slipX + 8 + ((i * 97) % (slipW - 16));
    const gy = slipY + 20 + ((i * 151) % (slipH - 40));
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.03)' : 'rgba(130,90,40,0.025)';
    ctx.fillRect(gx, gy, 2, 2);
  }

  const ink = '#141418';
  const mutedInk = '#52525B';
  const leftX = slipX + 42;
  const rightX = slipX + slipW - 42;
  const centerX = W / 2;

  const drawDashedDivider = (y: number) => {
    ctx.save();
    ctx.strokeStyle = '#9E9689';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(leftX, y);
    ctx.lineTo(rightX, y);
    ctx.stroke();
    ctx.restore();
  };

  // 3. POS Terminal Header
  let y = slipY + 76;
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.font = '900 34px "Courier New", monospace';
  ctx.fillText('AGBERO EXPRESS', centerX, y);

  y += 30;
  ctx.fillStyle = mutedInk;
  ctx.font = '700 16px "Courier New", monospace';
  ctx.fillText('LAGOS RUSH HOUR • DISPATCH POS', centerX, y);

  y += 26;
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-NG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timeStr = now.toLocaleTimeString('en-NG', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const refCode = `AGB-${Math.floor(100000 + ((hud.distanceTraveled * 73 + hud.cashEarned * 17) % 899999))}`;
  ctx.font = '600 15px "Courier New", monospace';
  ctx.fillText(`${dateStr.toUpperCase()}  ${timeStr}  |  REF: ${refCode}`, centerX, y);

  y += 28;
  drawDashedDivider(y);

  // 4. Big Centered Earnings Hero Block
  y += 46;
  ctx.fillStyle = mutedInk;
  ctx.font = '700 16px "Courier New", monospace';
  ctx.fillText('TOTAL RUN EARNINGS', centerX, y);

  y += 58;
  ctx.fillStyle = ink;
  ctx.font = '900 56px "Courier New", monospace';
  ctx.fillText(`₦${hud.cashEarned.toLocaleString()}`, centerX, y);

  y += 34;
  drawDashedDivider(y);

  // 5. Key-Value POS Receipt Line Items
  const drawRow = (label: string, value: string, boldValue = false) => {
    y += 40;
    ctx.textAlign = 'left';
    ctx.fillStyle = mutedInk;
    ctx.font = '700 18px "Courier New", monospace';
    ctx.fillText(label, leftX, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = ink;
    ctx.font = `${boldValue ? '900' : '700'} 19px "Courier New", monospace`;
    ctx.fillText(value, rightX, y);
  };

  drawRow('MERCHANT', 'AGBERO EXPRESS', true);
  drawRow('ROUTE', hud.routeLabel, true);
  drawRow('BIKE', hud.bikeName.toUpperCase());
  drawRow('DISTANCE', `${hud.distanceTraveled.toLocaleString()}m`);
  drawRow('NEAR MISSES', String(hud.nearMissCount), true);
  drawRow('DELIVERIES', String(hud.deliveriesCompleted));
  drawRow('BLACKOUTS SURVIVED', String(hud.blackoutsSurvived), true);

  y += 34;
  drawDashedDivider(y);

  // 6. Bold POS Status Stamp Box (APPROVED vs CRASHED AT XX KM/H)
  y += 32;
  const isApproved = hud.isVictory || !hud.isGameOver;
  const statusText = isApproved
    ? 'STATUS: APPROVED'
    : `CRASHED AT ${hud.speedKmh} KM/H`;
  const stampColor = isApproved ? '#15803D' : '#B91C1C';

  ctx.save();
  ctx.strokeStyle = stampColor;
  ctx.lineWidth = 4;
  ctx.fillStyle = isApproved ? 'rgba(21, 128, 61, 0.08)' : 'rgba(185, 28, 28, 0.08)';
  const boxH = 74;
  ctx.fillRect(leftX, y, rightX - leftX, boxH);
  ctx.strokeRect(leftX, y, rightX - leftX, boxH);

  ctx.fillStyle = stampColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 26px "Courier New", monospace';
  ctx.fillText(statusText, centerX, y + boxH / 2);
  ctx.restore();

  // 7. Thermal POS Barcode + Cheeky Lagos Footer
  y += 108;
  const barcodeW = 360;
  const barcodeX = centerX - barcodeW / 2;
  ctx.fillStyle = ink;
  for (let bx = 0; bx < barcodeW; bx += 6) {
    const hash = (bx * 37 + hud.cashEarned + hud.distanceTraveled) % 11;
    if (hash > 2) {
      const barW = hash > 7 ? 4 : 2;
      ctx.fillRect(barcodeX + bx, y, barW, 52);
    }
  }

  y += 78;
  ctx.textAlign = 'center';
  ctx.fillStyle = mutedInk;
  ctx.font = '700 14px "Courier New", monospace';
  ctx.fillText('*** CUSTOMER COPY • NO REFUNDS • GOD DEY ***', centerX, y);

  y += 24;
  ctx.fillStyle = '#71717A';
  ctx.font = '600 13px "Courier New", monospace';
  ctx.fillText('PLAY AGBERO EXPRESS: LAGOS RUSH HOUR', centerX, y);

  return canvas;
}

export async function shareOrDownloadPosReceipt(
  hud: GameHUDData
): Promise<'shared' | 'downloaded'> {
  const canvas = renderPosReceiptCanvas(hud);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) return 'downloaded';

  const fileName = `agbero-express-receipt-${hud.cashEarned}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });
  const statusLine = hud.isVictory
    ? 'APPROVED'
    : `CRASHED AT ${hud.speedKmh} KM/H`;
  const shareText = `AGBERO EXPRESS POS RECEIPT\nRoute: ${hud.routeLabel}\nEarnings: ₦${hud.cashEarned.toLocaleString()} | Near Misses: ${hud.nearMissCount} | Blackouts Survived: ${hud.blackoutsSurvived}\nStatus: ${statusLine}`;

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: 'Agbero Express POS Receipt',
        text: shareText,
        files: [file],
      });
      return 'shared';
    } catch {
      // Fall through to instant download if user cancels or platform blocks file share
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}

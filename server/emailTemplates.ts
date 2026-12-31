import type { StoredPaymentOrder } from './storeTypes.ts';

export function escapeEmailHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeEmailHref(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed.replace(/\/+$/, '');
  return 'https://aahora.ahsanali.bond';
}

export function resolveEmailLogoUrl(appUrl: string): string {
  const baseUrl = sanitizeEmailHref(appUrl);
  try {
    const parsed = new URL(baseUrl);
    const host = parsed.hostname.toLowerCase();
    if (
      parsed.protocol === 'https:' &&
      host !== 'localhost' &&
      host !== '127.0.0.1' &&
      !host.endsWith('.run.app')
    ) {
      return `${baseUrl}/icon-192.png`;
    }
  } catch {
    // Fall back to canonical public domain below
  }
  return 'https://aahora.ahsanali.bond/icon-192.png';
}

export function buildAahoraEmailLayout(opts: {
  preheader: string;
  eyebrow: string;
  eyebrowColor?: string;
  title: string;
  lead: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  securityNote?: string;
  appUrl: string;
}): string {
  const baseUrl = sanitizeEmailHref(opts.appUrl);
  const safeBaseUrl = escapeEmailHtml(baseUrl);
  const safeLogoUrl = escapeEmailHtml(resolveEmailLogoUrl(baseUrl));
  const safePreheader = escapeEmailHtml(opts.preheader);
  const safeEyebrow = escapeEmailHtml(opts.eyebrow);
  const eyebrowColor = opts.eyebrowColor || '#A78BFA';
  const safeTitle = escapeEmailHtml(opts.title);
  const safeLead = escapeEmailHtml(opts.lead);
  const safeCtaUrl = opts.ctaUrl ? escapeEmailHtml(opts.ctaUrl) : safeBaseUrl;
  const year = new Date().getFullYear();

  const ctaBlock = opts.ctaLabel
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 8px;">
        <tr>
          <td align="center" bgcolor="#7654F6" style="border-radius:10px;border:1px solid rgba(167,139,250,0.45);background:linear-gradient(135deg,#7654F6 0%,#6344E8 100%);">
            <a href="${safeCtaUrl}" target="_blank" style="display:inline-block;padding:12px 24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;font-weight:600;color:#FFFFFF;text-decoration:none;letter-spacing:0.01em;border-radius:10px;">${escapeEmailHtml(opts.ctaLabel)} &rarr;</a>
          </td>
        </tr>
      </table>`
    : '';

  const noteBlock = opts.securityNote
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;">
        <tr>
          <td style="padding:12px 14px;background-color:#1A162B;border:1px solid rgba(167,139,250,0.18);border-radius:10px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.55;color:#A7A2B8;">
            ${escapeEmailHtml(opts.securityNote)}
          </td>
        </tr>
      </table>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="dark" />
  <meta name="supported-color-schemes" content="dark" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#090811;color:#F8F7FF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${safePreheader}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#090811" style="background-color:#090811;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px;width:100%;">
          <!-- Brand Header -->
          <tr>
            <td style="padding:0 4px 18px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle">
                    <a href="${safeBaseUrl}" target="_blank" style="text-decoration:none;display:inline-block;">
                      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                        <tr>
                          <td align="center" valign="middle" width="52" height="52" bgcolor="#151222" style="width:52px;height:52px;padding:3px;border-radius:50%;background-color:#151222;border:2px solid #7654F6;box-shadow:0 0 0 1px rgba(167,139,250,0.35),0 6px 18px rgba(118,84,246,0.28);">
                            <img src="${safeLogoUrl}" alt="AAHORA" width="44" height="44" style="display:block;width:44px;height:44px;border-radius:50%;border:1px solid rgba(240,155,203,0.45);background-color:#090811;color:#F8F7FF;font-size:13px;font-weight:700;text-align:center;line-height:44px;" />
                          </td>
                          <td style="padding-left:12px;vertical-align:middle;">
                            <div style="font-size:16px;font-weight:700;color:#F8F7FF;letter-spacing:0.06em;line-height:1.15;">AAHORA</div>
                            <div style="font-size:11px;color:#A7A2B8;letter-spacing:0.03em;margin-top:2px;">One Platform. Endless Possibilities.</div>
                          </td>
                        </tr>
                      </table>
                    </a>
                  </td>
                  <td align="right" valign="middle" style="font-size:11px;color:#78728E;">
                    <a href="${safeBaseUrl}/#/help" target="_blank" style="color:#A7A2B8;text-decoration:none;">Help Center</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Card -->
          <tr>
            <td bgcolor="#131020" style="background-color:#131020;border:1px solid rgba(255,255,255,0.10);border-radius:16px;overflow:hidden;">
              <!-- Top Gradient Accent -->
              <div style="height:3px;width:100%;background:linear-gradient(90deg,#7654F6 0%,#A78BFA 52%,#F09BCB 100%);font-size:0;line-height:0;">&nbsp;</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="padding:32px 30px 28px;">
                    <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:${eyebrowColor};margin-bottom:10px;">${safeEyebrow}</div>
                    <h1 style="margin:0 0 12px;font-size:24px;line-height:1.25;font-weight:700;color:#F8F7FF;letter-spacing:-0.02em;">${safeTitle}</h1>
                    <p style="margin:0 0 22px;font-size:14px;line-height:1.65;color:#B8B3CA;">${safeLead}</p>
                    ${opts.bodyHtml}
                    ${ctaBlock}
                    ${noteBlock}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Legal & Support Footer -->
          <tr>
            <td style="padding:22px 8px 0;text-align:center;">
              <div style="height:1px;width:100%;background:linear-gradient(90deg,rgba(118,84,246,0) 0%,rgba(167,139,250,0.28) 50%,rgba(118,84,246,0) 100%);margin-bottom:18px;font-size:0;line-height:0;">&nbsp;</div>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 12px;">
                <tr>
                  <td align="center" valign="middle" width="24" height="24" bgcolor="#151222" style="width:24px;height:24px;padding:2px;border-radius:50%;background-color:#151222;border:1px solid rgba(167,139,250,0.5);">
                    <img src="${safeLogoUrl}" alt="AA" width="20" height="20" style="display:block;width:20px;height:20px;border-radius:50%;background-color:#090811;" />
                  </td>
                  <td style="padding-left:8px;vertical-align:middle;font-size:11px;font-weight:600;letter-spacing:0.06em;color:#D4D0E5;">
                    AAHORA TECHNOLOGIES
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 10px;font-size:11px;line-height:1.8;color:#A7A2B8;">
                <a href="${safeBaseUrl}/#/privacy" target="_blank" style="color:#A7A2B8;text-decoration:none;">Privacy Policy</a>
                &nbsp;&middot;&nbsp;
                <a href="${safeBaseUrl}/#/terms" target="_blank" style="color:#A7A2B8;text-decoration:none;">Terms of Service</a>
                &nbsp;&middot;&nbsp;
                <a href="${safeBaseUrl}/#/terms" target="_blank" style="color:#A7A2B8;text-decoration:none;">Acceptable Use</a>
                &nbsp;&middot;&nbsp;
                <a href="${safeBaseUrl}/#/privacy" target="_blank" style="color:#A7A2B8;text-decoration:none;">Cookie Notice</a>
                &nbsp;&middot;&nbsp;
                <a href="${safeBaseUrl}/#/pricing" target="_blank" style="color:#A7A2B8;text-decoration:none;">Billing &amp; Plans</a>
              </p>
              <p style="margin:0 0 12px;font-size:11px;line-height:1.8;color:#78728E;">
                <a href="${safeBaseUrl}/#/help" target="_blank" style="color:#A78BFA;text-decoration:none;">Help Center</a>
                &nbsp;&middot;&nbsp;
                <a href="${safeBaseUrl}/#/contact" target="_blank" style="color:#A78BFA;text-decoration:none;">Contact Support</a>
                &nbsp;&middot;&nbsp;
                <a href="${safeBaseUrl}" target="_blank" style="color:#A78BFA;text-decoration:none;">aahora.ahsanali.bond</a>
              </p>
              <p style="margin:0 0 6px;font-size:11px;line-height:1.6;color:#6E6884;">
                This automated message was sent by <strong style="color:#A7A2B8;font-weight:600;">AAHORA Technologies</strong> from <a href="mailto:aahora@ahsanali.bond" style="font-family:'JetBrains Mono',Consolas,monospace;color:#A78BFA;text-decoration:none;">aahora@ahsanali.bond</a>.
                Please do not reply directly to this notification — reach us anytime at <a href="mailto:aahora@ahsanali.bond" style="color:#A78BFA;text-decoration:none;">aahora@ahsanali.bond</a> or through our Contact Support page.
              </p>
              <p style="margin:0;font-size:11px;color:#58526B;">
                &copy; ${year} AAHORA Technologies. All rights reserved.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildOtpEmailHtml(name: string, otp: string, appUrl: string): string {
  const safeOtp = escapeEmailHtml(otp);
  const bodyHtml = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 4px;">
      <tr>
        <td align="center" bgcolor="#0C0A15" style="background-color:#0C0A15;border:1px solid rgba(118,84,246,0.45);border-radius:12px;padding:24px 16px;">
          <div style="font-size:11px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:#A78BFA;margin-bottom:10px;">One-Time Verification Code</div>
          <div style="font-family:'JetBrains Mono',Consolas,'Courier New',monospace;font-size:36px;font-weight:700;letter-spacing:0.28em;color:#FFFFFF;padding-left:0.28em;">${safeOtp}</div>
          <div style="margin-top:12px;font-size:12px;color:#A7A2B8;">Expires in <strong style="color:#F8F7FF;">10 minutes</strong> &middot; Single use only</div>
        </td>
      </tr>
    </table>`;

  return buildAahoraEmailLayout({
    preheader: `Your AAHORA verification code is ${otp}. Valid for 10 minutes.`,
    eyebrow: 'Email Verification',
    eyebrowColor: '#A78BFA',
    title: 'Verify your email address',
    lead: `Hi ${name}, enter the 6-digit security code below to finish creating your AAHORA workspace. Your account is only activated once this step is complete.`,
    bodyHtml,
    ctaLabel: 'Return to AAHORA',
    ctaUrl: sanitizeEmailHref(appUrl),
    securityNote:
      'Security reminder: Never share this code with anyone. AAHORA staff will never ask for your verification code or password. If you did not request this email, you can safely ignore it.',
    appUrl,
  });
}

export function buildPaymentVerifiedEmailHtml(order: StoredPaymentOrder, appUrl: string): string {
  const baseUrl = sanitizeEmailHref(appUrl);
  const safePlan = escapeEmailHtml(order.plan.toUpperCase());
  const safeCycle = escapeEmailHtml(order.billingCycle === 'annual' ? 'Annual' : 'Monthly');
  const safeRef = escapeEmailHtml(order.referenceCode);
  const safeTid = escapeEmailHtml(order.tid || 'Verified');
  const safeDate = escapeEmailHtml(
    new Date(order.verifiedAt || order.updatedAt || Date.now()).toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
  );
  const discountRow =
    order.couponCode && order.discountUsd
      ? `<tr>
          <td style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#A7A2B8;font-size:13px;">Promo Discount (${escapeEmailHtml(order.couponCode)})</td>
          <td align="right" style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#34D399;font-size:13px;font-family:'JetBrains Mono',Consolas,monospace;">&minus;$${order.discountUsd.toFixed(2)}</td>
        </tr>`
      : '';

  const isFreeCoupon = order.verifiedBy === 'coupon' || (order.amountPkr === 0 && Boolean(order.couponCode));
  const receiptLabel = isFreeCoupon ? 'Free Trial Receipt' : 'Payment Receipt';
  const statusLabel = isFreeCoupon ? '&#10003; Free Trial Active' : '&#10003; Verified &amp; Active';
  const dateLabel = isFreeCoupon ? 'Activated On' : 'Verified On';
  const totalLabel = isFreeCoupon ? 'Total Due' : 'Total Paid';
  const totalDisplay = isFreeCoupon
    ? `Rs. 0 <span style="font-size:11px;font-weight:600;color:#34D399;">(100% Free)</span>`
    : `Rs. ${order.amountPkr.toLocaleString()} <span style="font-size:11px;font-weight:500;color:#A7A2B8;">($${order.amountUsd.toFixed(2)})</span>`;

  const bodyHtml = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0C0A15" style="background-color:#0C0A15;border:1px solid rgba(52,211,153,0.28);border-radius:12px;overflow:hidden;">
      <tr>
        <td style="padding:18px 20px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td style="padding:0 0 12px;border-bottom:1px solid rgba(255,255,255,0.08);font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#34D399;">${receiptLabel}</td>
              <td align="right" style="padding:0 0 12px;border-bottom:1px solid rgba(255,255,255,0.08);font-size:11px;font-weight:600;color:#34D399;">${statusLabel}</td>
            </tr>
            <tr>
              <td style="padding:10px 0 9px;border-bottom:1px solid rgba(255,255,255,0.06);color:#A7A2B8;font-size:13px;">Subscription Plan</td>
              <td align="right" style="padding:10px 0 9px;border-bottom:1px solid rgba(255,255,255,0.06);color:#F8F7FF;font-size:13px;font-weight:600;">AAHORA ${safePlan} (${safeCycle})</td>
            </tr>
            <tr>
              <td style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#A7A2B8;font-size:13px;">Reference Code</td>
              <td align="right" style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#F8F7FF;font-size:12px;font-family:'JetBrains Mono',Consolas,monospace;">${safeRef}</td>
            </tr>
            <tr>
              <td style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#A7A2B8;font-size:13px;">${isFreeCoupon ? 'Activation Code' : 'Transaction ID'}</td>
              <td align="right" style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#F8F7FF;font-size:12px;font-family:'JetBrains Mono',Consolas,monospace;word-break:break-all;">${safeTid}</td>
            </tr>
            <tr>
              <td style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#A7A2B8;font-size:13px;">${dateLabel}</td>
              <td align="right" style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#F8F7FF;font-size:13px;">${safeDate}</td>
            </tr>
            ${discountRow}
            <tr>
              <td style="padding:12px 0 2px;color:#F8F7FF;font-size:14px;font-weight:600;">${totalLabel}</td>
              <td align="right" style="padding:12px 0 2px;color:#A78BFA;font-size:16px;font-weight:700;font-family:'JetBrains Mono',Consolas,monospace;">${totalDisplay}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>`;

  return buildAahoraEmailLayout({
    preheader: isFreeCoupon
      ? `Your free coupon worked! AAHORA ${order.plan.toUpperCase()} (${order.referenceCode}) is now active.`
      : `Payment verified! Your AAHORA ${order.plan.toUpperCase()} plan (${order.referenceCode}) is now active.`,
    eyebrow: isFreeCoupon ? 'Launch Coupon Activated' : 'Payment Confirmed',
    eyebrowColor: '#34D399',
    title: `AAHORA ${order.plan.toUpperCase()} Plan Activated`,
    lead: isFreeCoupon
      ? `Hi ${order.userName}, your 100% free promotional coupon has been applied! All ${order.plan.toUpperCase()} features and higher limits are unlocked immediately on your account at zero cost.`
      : `Hi ${order.userName}, thank you for upgrading! Your payment has been confirmed and all ${order.plan.toUpperCase()} features and higher limits are unlocked immediately on your account.`,
    bodyHtml,
    ctaLabel: 'Open My Dashboard',
    ctaUrl: `${baseUrl}/#/dashboard/billing`,
    securityNote:
      'Keep this receipt for your records. Need billing assistance or have a question about your subscription? Visit our Contact Support page with your reference code.',
    appUrl,
  });
}

export function buildSystemTestEmailHtml(name: string, fromEmail: string, appUrl: string): string {
  const baseUrl = sanitizeEmailHref(appUrl);
  const safeFrom = escapeEmailHtml(fromEmail);
  const safeHost = escapeEmailHtml(baseUrl);
  const safeTime = escapeEmailHtml(
    new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'medium' })
  );

  const bodyHtml = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0C0A15" style="background-color:#0C0A15;border:1px solid rgba(118,84,246,0.32);border-radius:12px;">
      <tr>
        <td style="padding:18px 20px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td style="padding:0 0 10px;border-bottom:1px solid rgba(255,255,255,0.06);color:#A7A2B8;font-size:12px;">Delivery Status</td>
              <td align="right" style="padding:0 0 10px;border-bottom:1px solid rgba(255,255,255,0.06);color:#34D399;font-size:12px;font-weight:600;">&#10003; Connected &amp; Verified</td>
            </tr>
            <tr>
              <td style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#A7A2B8;font-size:12px;">Sender Identity</td>
              <td align="right" style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#F8F7FF;font-size:12px;font-family:'JetBrains Mono',Consolas,monospace;">${safeFrom}</td>
            </tr>
            <tr>
              <td style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#A7A2B8;font-size:12px;">Application Domain</td>
              <td align="right" style="padding:9px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#A78BFA;font-size:12px;font-family:'JetBrains Mono',Consolas,monospace;">${safeHost}</td>
            </tr>
            <tr>
              <td style="padding:9px 0 0;color:#A7A2B8;font-size:12px;">Dispatched At</td>
              <td align="right" style="padding:9px 0 0;color:#F8F7FF;font-size:12px;">${safeTime}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>`;

  return buildAahoraEmailLayout({
    preheader: 'AAHORA transactional email delivery test succeeded.',
    eyebrow: 'Email System Check',
    eyebrowColor: '#F09BCB',
    title: 'Transactional email is live',
    lead: `Hi ${name}, this diagnostic message confirms that your AAHORA email delivery pipeline is properly authenticated and ready to send verification codes and payment receipts.`,
    bodyHtml,
    ctaLabel: 'Open AAHORA',
    ctaUrl: baseUrl,
    securityNote:
      'Triggered manually by the site owner. No customer accounts or billing records were modified.',
    appUrl,
  });
}

export function buildSupportReplyEmailHtml(opts: {
  recipientName: string;
  ticketSubject: string;
  ticketId: string;
  replyBody: string;
  appUrl: string;
}): string {
  const baseUrl = sanitizeEmailHref(opts.appUrl);
  const safeSubject = escapeEmailHtml(opts.ticketSubject);
  const safeTicketId = escapeEmailHtml(opts.ticketId.slice(0, 8).toUpperCase());
  const safeMessageHtml = escapeEmailHtml(opts.replyBody).replace(/\r?\n/g, '<br/>');

  const bodyHtml = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0C0A15" style="background-color:#0C0A15;border:1px solid rgba(118,84,246,0.35);border-radius:12px;">
      <tr>
        <td style="padding:18px 20px;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#A78BFA;margin-bottom:6px;">
            Ticket #${safeTicketId} &middot; ${safeSubject}
          </div>
          <div style="height:1px;background-color:rgba(255,255,255,0.08);margin:10px 0 14px;font-size:0;line-height:0;">&nbsp;</div>
          <div style="font-size:14px;line-height:1.7;color:#F8F7FF;">${safeMessageHtml}</div>
        </td>
      </tr>
    </table>`;

  return buildAahoraEmailLayout({
    preheader: `AAHORA Support updated your request: ${opts.ticketSubject}`,
    eyebrow: 'Support Response',
    eyebrowColor: '#A78BFA',
    title: 'Reply from AAHORA Support',
    lead: `Hi ${opts.recipientName}, our support team has responded to your inquiry regarding "${opts.ticketSubject}".`,
    bodyHtml,
    ctaLabel: 'Visit Help Center',
    ctaUrl: `${baseUrl}/#/contact`,
    securityNote:
      'Need to follow up? Visit our Contact Support page with your ticket reference so our team can respond promptly.',
    appUrl: opts.appUrl,
  });
}

export function buildWaitlistBroadcastEmailHtml(opts: {
  subject: string;
  heading: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
  couponCode?: string;
  couponLabel?: string;
  appUrl: string;
}): string {
  const baseUrl = sanitizeEmailHref(opts.appUrl);
  const safeBody = escapeEmailHtml(opts.body).replace(/\r?\n/g, '<br/>');
  const safeCoupon = opts.couponCode ? escapeEmailHtml(opts.couponCode.trim().toUpperCase()) : '';
  const safeCouponLabel = opts.couponLabel ? escapeEmailHtml(opts.couponLabel) : 'Special Launch Offer';
  const targetUrl = sanitizeEmailHref(opts.ctaUrl || `${baseUrl}/#/pricing`);
  const ctaText = (opts.ctaLabel || 'Explore AAHORA').trim();

  const couponBlock = safeCoupon
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0C0A15" style="background-color:#0C0A15;border:1px solid rgba(52,211,153,0.38);border-radius:12px;margin-top:18px;">
        <tr>
          <td align="center" style="padding:18px 20px;">
            <div style="font-size:10px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#34D399;margin-bottom:6px;">${safeCouponLabel}</div>
            <div style="font-family:'JetBrains Mono',Consolas,monospace;font-size:24px;font-weight:700;letter-spacing:0.14em;color:#F8F7FF;padding:8px 18px;border:1px dashed rgba(167,139,250,0.45);border-radius:8px;display:inline-block;">${safeCoupon}</div>
            <div style="font-size:12px;color:#A7A2B8;margin-top:8px;">Enter this code on the Pricing page to activate your offer immediately.</div>
          </td>
        </tr>
      </table>`
    : '';

  const bodyHtml = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0C0A15" style="background-color:#0C0A15;border:1px solid rgba(118,84,246,0.32);border-radius:12px;">
      <tr>
        <td style="padding:20px 22px;font-size:14px;line-height:1.72;color:#E9E5F5;">
          ${safeBody}
        </td>
      </tr>
    </table>${couponBlock}`;

  return buildAahoraEmailLayout({
    preheader: opts.subject,
    eyebrow: 'Launch Update',
    eyebrowColor: '#F09BCB',
    title: opts.heading,
    lead: 'Thank you for joining the AAHORA early-access waitlist.',
    bodyHtml,
    ctaLabel: ctaText,
    ctaUrl: targetUrl,
    securityNote:
      'You received this launch email because you subscribed on the AAHORA Coming Soon waitlist. If this was a mistake, you can simply ignore this message.',
    appUrl: opts.appUrl,
  });
}

export function buildPlanExpiryReminderEmailHtml(opts: {
  userName: string;
  planName: string;
  billingCycle: string;
  expiresAt: string;
  daysLeft: number;
  appUrl: string;
}): string {
  const baseUrl = sanitizeEmailHref(opts.appUrl);
  const safePlan = escapeEmailHtml(opts.planName.toUpperCase());
  const safeCycle = escapeEmailHtml(opts.billingCycle);
  const safeDate = escapeEmailHtml(
    new Date(opts.expiresAt).toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' })
  );
  const safeDays = opts.daysLeft <= 1 ? 'less than 1 day' : `${opts.daysLeft} days`;

  const bodyHtml = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0C0A15" style="background-color:#0C0A15;border:1px solid rgba(251,191,36,0.35);border-radius:12px;">
      <tr>
        <td style="padding:18px 20px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td style="padding:0 0 10px;border-bottom:1px solid rgba(255,255,255,0.06);color:#A7A2B8;font-size:13px;">Active Plan</td>
              <td align="right" style="padding:0 0 10px;border-bottom:1px solid rgba(255,255,255,0.06);color:#F8F7FF;font-size:13px;font-weight:600;">AAHORA ${safePlan} (${safeCycle})</td>
            </tr>
            <tr>
              <td style="padding:10px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#A7A2B8;font-size:13px;">Time Remaining</td>
              <td align="right" style="padding:10px 0;border-bottom:1px solid rgba(255,255,255,0.06);color:#FBBF24;font-size:13px;font-weight:600;">${escapeEmailHtml(safeDays)}</td>
            </tr>
            <tr>
              <td style="padding:10px 0 0;color:#A7A2B8;font-size:13px;">Expires On</td>
              <td align="right" style="padding:10px 0 0;color:#F8F7FF;font-size:13px;">${safeDate}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>`;

  return buildAahoraEmailLayout({
    preheader: `Reminder: Your AAHORA ${opts.planName.toUpperCase()} plan expires in ${safeDays}.`,
    eyebrow: 'Renewal Reminder',
    eyebrowColor: '#FBBF24',
    title: `Your ${safePlan} plan expires soon`,
    lead: `Hi ${opts.userName}, your AAHORA ${safePlan} access is set to end on ${safeDate}. Renew before it expires to keep uninterrupted access to higher daily limits, batch sizes, and priority processing.`,
    bodyHtml,
    ctaLabel: 'Renew or Upgrade Plan',
    ctaUrl: `${baseUrl}/#/pricing`,
    securityNote:
      'If you do not renew, your account will automatically move to the Free plan with zero unexpected charges.',
    appUrl: opts.appUrl,
  });
}

export function buildPlanExpiredEmailHtml(opts: {
  userName: string;
  previousPlan: string;
  appUrl: string;
}): string {
  const baseUrl = sanitizeEmailHref(opts.appUrl);
  const safePlan = escapeEmailHtml(opts.previousPlan.toUpperCase());

  const bodyHtml = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0C0A15" style="background-color:#0C0A15;border:1px solid rgba(167,139,250,0.28);border-radius:12px;">
      <tr>
        <td style="padding:18px 20px;font-size:13px;line-height:1.68;color:#E9E5F5;">
          Your saved account projects, favorites, and settings remain safe. You can continue using AAHORA on the <strong>Free plan</strong> or reactivate <strong>${safePlan}</strong> anytime.
        </td>
      </tr>
    </table>`;

  return buildAahoraEmailLayout({
    preheader: `Your AAHORA ${opts.previousPlan.toUpperCase()} plan has ended and switched to Free.`,
    eyebrow: 'Plan Update',
    eyebrowColor: '#A78BFA',
    title: `Your ${safePlan} access has ended`,
    lead: `Hi ${opts.userName}, your AAHORA ${safePlan} period has concluded and your account has automatically moved back to the Free tier.`,
    bodyHtml,
    ctaLabel: 'View Plans & Reactivate',
    ctaUrl: `${baseUrl}/#/pricing`,
    securityNote:
      'No further charges were made. Contact support anytime if you have questions about your subscription history.',
    appUrl: opts.appUrl,
  });
}

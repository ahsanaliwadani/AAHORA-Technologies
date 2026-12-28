export function generateAppsScriptCode(appUrl: string, accountNumber = '03346920422'): string {
  const cleanOrigin = (appUrl || 'https://aahora.ahsanali.bond').replace(/\/+$/, '');
  const webhookUrl = `${cleanOrigin}/api/payments/apps-script-webhook`;

  return `/**
 * ============================================================================
 * AAHORA TECHNOLOGIES — GMAIL PAYMENT VERIFICATION GATEWAY (Google Apps Script)
 * ============================================================================
 * Setup (2 Minutes):
 *  1. Open https://script.google.com -> New Project -> Paste this entire code.
 *  2. Open Project Settings (gear icon) -> Script Properties -> Add Property:
 *       Property: AAHORA_WEBHOOK_SECRET
 *       Value:    <paste PAYMENT_WEBHOOK_SECRET from your server .env file>
 *  3. Select "setupGateway" in top toolbar and click Run (grant Gmail permission).
 *  4. It immediately tests connection, installs a 1-minute Gmail trigger, and syncs!
 * ============================================================================
 */

const AAHORA_WEBHOOK_URL = '${webhookUrl}';
const ACCOUNT_WATCH_NUMBER = '${accountNumber}';
const GMAIL_LABEL_NAME = 'AAHORA-Synced';

function getWebhookSecret_() {
  const secret = PropertiesService.getScriptProperties().getProperty('AAHORA_WEBHOOK_SECRET');
  if (!secret || secret.trim().length < 12) {
    throw new Error(
      'Missing AAHORA_WEBHOOK_SECRET in Script Properties. Open Project Settings -> Script Properties and add PAYMENT_WEBHOOK_SECRET from your .env file.'
    );
  }
  return secret.trim();
}

function bytesToHex_(bytes) {
  return bytes
    .map(function (b) {
      const v = b < 0 ? b + 256 : b;
      return ('0' + v.toString(16)).slice(-2);
    })
    .join('');
}

function toAsciiJson_(obj) {
  return JSON.stringify(obj).replace(/[\\u007f-\\uffff]/g, function (ch) {
    return '\\\\u' + ('0000' + ch.charCodeAt(0).toString(16)).slice(-4);
  });
}

function postSignedToAahora_(payloadObj) {
  const secret = getWebhookSecret_();
  const timestamp = String(Math.floor(Date.now() / 1000));
  const rawBody = toAsciiJson_(payloadObj);
  const sigBytes = Utilities.computeHmacSha256Signature(
    timestamp + '.' + rawBody,
    secret,
    Utilities.Charset.UTF_8
  );
  const signatureHex = bytesToHex_(sigBytes);

  const response = UrlFetchApp.fetch(AAHORA_WEBHOOK_URL, {
    method: 'post',
    contentType: 'application/json; charset=utf-8',
    headers: {
      'X-AAHORA-Timestamp': timestamp,
      'X-AAHORA-Signature': signatureHex,
    },
    payload: rawBody,
    muteHttpExceptions: true,
  });

  const code = response.getResponseCode();
  const text = response.getContentText();
  if (code < 200 || code >= 300) {
    throw new Error('AAHORA Webhook HTTP ' + code + ': ' + text);
  }
  return JSON.parse(text);
}

/**
 * Run once to connect & verify webhook handshake and install automatic 1-min Gmail polling.
 */
function setupGateway() {
  const ping = testWebhookConnection();
  Logger.log('Gateway Ping Result: ' + JSON.stringify(ping));

  const triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'checkPaymentEmails') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  ScriptApp.newTrigger('checkPaymentEmails')
    .timeBased()
    .everyMinutes(1)
    .create();

  Logger.log('1-minute Gmail payment inspection trigger installed.');
  checkPaymentEmails();
}

/**
 * Verify live HMAC-signed connection with AAHORA Admin Panel.
 */
function testWebhookConnection() {
  const res = postSignedToAahora_({ event: 'ping' });
  Logger.log('AAHORA Connection Verified: ' + JSON.stringify(res));
  return res;
}

function extractPaymentFields_(subject, bodyText) {
  const rawHaystack = (subject || '') + '\\n' + (bodyText || '');
  const lines = rawHaystack.split(/\\r?\\n/).map(function (ln) {
    return ln.replace(/\\s+/g, ' ').trim();
  });

  // 1. Amount Received / Total Amount (strictly ignoring Service Fee / Tax lines)
  var amountPkr = null;
  const highPriorityAmtPatterns = [
    /Amount\\s+Received[\\s:\\-]{0,16}(?:PKR|Rs\\.?)\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)/i,
    /Total\\s+Amount[\\s:\\-]{0,16}(?:PKR|Rs\\.?)\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)/i,
    /(?:amount|received|credited|sum)\\s*[:\\-]?\\s*(?:PKR|Rs\\.?)\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)/i,
  ];
  for (var hp = 0; hp < highPriorityAmtPatterns.length; hp++) {
    const m = rawHaystack.match(highPriorityAmtPatterns[hp]);
    if (m && m[1]) {
      const parsed = parseFloat(m[1].replace(/,/g, ''));
      if (!isNaN(parsed) && parsed > 0) {
        amountPkr = Math.round(parsed * 100) / 100;
        break;
      }
    }
  }
  if (!amountPkr) {
    for (var li = 0; li < lines.length; li++) {
      const line = lines[li];
      if (!line || /service\\s*fee|incl\\.?\\s*tax|\\btax\\b|\\bvat\\b|\\bfee\\b/i.test(line)) continue;
      const lm =
        line.match(/(?:PKR|Rs\\.?)\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)/i) ||
        line.match(/([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*(?:PKR|Rs\\.?|\\/-)/i);
      if (lm && lm[1]) {
        const lp = parseFloat(lm[1].replace(/,/g, ''));
        if (!isNaN(lp) && lp > 0) {
          amountPkr = Math.round(lp * 100) / 100;
          break;
        }
      }
    }
  }

  // 2. Transaction ID (supports NayaPay wrapped lines like "TMICFBPK2812270607926\\n80374")
  var tid = '';
  const tidBlockMatch = rawHaystack.match(
    /(?:Transaction\\s*(?:ID|No\\.?|Number|Ref(?:erence)?)|Trx\\s*(?:ID|No\\.?)|TID|RRN|STAN|Payment\\s*ID|Ref(?:erence)?\\s*(?:ID|No\\.?|Number|#))\\s*[:#\\-]?\\s*([A-Z0-9][A-Z0-9\\-\\r\\n\\t ]{4,64})/i
  );
  if (tidBlockMatch && tidBlockMatch[1]) {
    const rawBlock = tidBlockMatch[1]
      .split(/\\b(?:ADDITIONAL\\s+INFORMATION|AMOUNT\\s+DETAILS|TRANSACTION\\s+DETAILS|SOURCE\\s+ACC|SOURCE\\s+BANK|RAAST\\s+ID|DESTINATION|CHANNEL|VIEW\\s+YOUR|FROM|TO|ON|AT|FOR|AMOUNT|PKR|RS|DATE|STATUS)\\b/i)[0]
      .trim();
    // Join wrapped token lines belonging to a single alphanumeric Transaction ID
    const blockLines = rawBlock.split(/\\r?\\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    var joined = '';
    for (var bi = 0; bi < blockLines.length; bi++) {
      var chunk = blockLines[bi].replace(/\\s+/g, '');
      if (/^[A-Z0-9\\-]+$/i.test(chunk)) {
        joined += chunk;
        if (joined.length >= 36) break;
      } else {
        break;
      }
    }
    tid = (joined || rawBlock.replace(/\\s+/g, ' ')).toUpperCase();
  }

  // 3. Extract trailing 11 numeric digits from TID (or fallback excluding receiver account number)
  var tidDigits = tid.replace(/\\D/g, '');
  var tidLast11 = tidDigits.length >= 11 ? tidDigits.slice(-11) : '';
  if (!tidLast11) {
    const cleanAcct = ACCOUNT_WATCH_NUMBER.replace(/\\D/g, '');
    const numericRuns = rawHaystack.match(/\\d[\\d\\s\\-\\r\\n]{9,36}\\d/g) || [];
    for (var n = 0; n < numericRuns.length; n++) {
      var candidate = numericRuns[n].replace(/\\D/g, '');
      if (candidate.length >= 11 && candidate.slice(-10) !== cleanAcct.slice(-10)) {
        tidLast11 = candidate.slice(-11);
        if (!tid) tid = candidate;
        break;
      }
    }
  }

  // 4. Match AAHORA order reference code (AAH-XXXXXX)
  var refCode = '';
  const refMatch = rawHaystack.match(/\\b(AAH-[A-Z0-9]{4,10})\\b/i);
  if (refMatch && refMatch[1]) {
    refCode = refMatch[1].toUpperCase();
  }

  // 5. Extract sender title, bank, and channel (exact NayaPay ADDITIONAL INFORMATION fields)
  var srcTitle = '';
  var srcBank = '';
  var channel = '';
  const titleMatch = rawHaystack.match(/Source\\s*Acc\\.?\\s*Title[\\s:\\-]{0,12}([^\\r\\n]{2,60})/i);
  if (titleMatch && titleMatch[1]) srcTitle = titleMatch[1].trim();
  const bankMatch = rawHaystack.match(/Source\\s*Bank[\\s:\\-]{0,12}([^\\r\\n]{2,60})/i);
  if (bankMatch && bankMatch[1]) srcBank = bankMatch[1].trim();
  const channelMatch = rawHaystack.match(/Channel[\\s:\\-]{0,12}([^\\r\\n]{2,40})/i);
  if (channelMatch && channelMatch[1]) channel = channelMatch[1].trim();

  var senderName = '';
  if (srcTitle || srcBank || channel) {
    senderName = srcTitle;
    var meta = [srcBank, channel].filter(Boolean).join(' - ');
    if (meta) senderName = senderName ? senderName + ' (' + meta + ')' : meta;
  } else {
    const senderMatch = rawHaystack.match(/(?:received\\s+from|sent\\s+by|from\\s+account|sender)\\s*[:\\-]?\\s*([A-Za-z0-9 .@_-]{3,60})/i);
    if (senderMatch && senderMatch[1]) {
      senderName = senderMatch[1].trim();
    }
  }

  return {
    amountPkr: amountPkr,
    tid: tid,
    tidLast11: tidLast11,
    refCode: refCode,
    senderName: senderName.slice(0, 120),
  };
}

/**
 * Inspects unread Gmail payment alerts (NayaPay Cha-Ching, Raast, Easypaisa, JazzCash, Bank)
 * and forwards parsed payment details securely to AAHORA.
 */
function checkPaymentEmails() {
  const query =
    'is:unread newer_than:3d (from:service@nayapay.com OR from:nayapay.com OR "Cha-Ching" OR "Amount Received" OR "' +
    ACCOUNT_WATCH_NUMBER +
    '" OR "PK09NAYA" OR "Raast" OR "SadaPay" OR "Easypaisa" OR "JazzCash" OR "credited" OR "money received" OR "payment received" OR "received PKR" OR "received Rs" OR "AAH-")';

  const threads = GmailApp.search(query, 0, 30);
  if (!threads.length) {
    return;
  }

  var label = GmailApp.getUserLabelByName(GMAIL_LABEL_NAME);
  if (!label) {
    label = GmailApp.createLabel(GMAIL_LABEL_NAME);
  }

  for (var t = 0; t < threads.length; t++) {
    const thread = threads[t];
    const messages = thread.getMessages();

    for (var m = 0; m < messages.length; m++) {
      const msg = messages[m];
      if (!msg.isUnread()) continue;

      const subject = msg.getSubject() || '';
      const from = msg.getFrom() || '';
      const rawBody = msg.getPlainBody() || '';
      const extracted = extractPaymentFields_(subject, rawBody);
      const compactSnippet = rawBody.replace(/\\s+/g, ' ').trim();

      try {
        const result = postSignedToAahora_({
          event: 'gmail_payment',
          gmailMessageId: msg.getId(),
          from: from.slice(0, 220),
          subject: subject.slice(0, 280),
          receivedAt: msg.getDate().toISOString(),
          extractedAmountPkr: extracted.amountPkr,
          extractedTid: extracted.tid,
          extractedTidLast11: extracted.tidLast11,
          extractedReference: extracted.refCode,
          extractedSender: extracted.senderName,
          snippet: compactSnippet.slice(0, 2200),
        });

        Logger.log('Processed Gmail Alert (' + subject + ') -> ' + JSON.stringify(result));
        msg.markRead();
      } catch (err) {
        Logger.log('Failed to sync email (' + subject + '): ' + err);
      }
    }

    thread.addLabel(label);
  }
}
`;
}

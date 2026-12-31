export function generateAppsScriptCode(appUrl: string, accountNumber = '03346920422'): string {
  const cleanOrigin = (appUrl || 'https://aahora.ahsanali.bond').replace(/\/+$/, '');
  const webhookUrl = `${cleanOrigin}/api/payments/apps-script-webhook`;

  return `/**
 * ============================================================================
 * AAHORA TECHNOLOGIES — NAYAPAY GMAIL PAYMENT VERIFICATION GATEWAY (Apps Script)
 * Only NayaPay (service@nayapay.com) payment notifications are supported.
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
 * Run once to connect & verify webhook handshake and install automatic 1-min NayaPay Gmail polling.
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

  Logger.log('1-minute NayaPay Gmail payment inspection trigger installed.');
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

/**
 * Verify sender address and Gmail Authentication-Results DKIM signature for genuine NayaPay alerts.
 */
function isGenuineNayaPay_(msg) {
  const from = msg.getFrom();
  const addr = (from.match(/<([^>]+)>\\s*$/) || [null, from])[1].trim().toLowerCase();
  if (addr !== 'service@nayapay.com') return false;
  const headers = msg.getRawContent().split(/\\r?\\n\\r?\\n/)[0].replace(/\\r?\\n[ \\t]+/g, ' ');
  const auth = headers.match(/^Authentication-Results:\\s*mx\\.google\\.com;.*$/im);
  return !!auth && /dkim=pass[^;]*header\\.i=@([a-z0-9-]+\\.)*nayapay\\.com(?=[\\s;]|$)/i.test(auth[0]);
}

function normalizeAlertText_(text) {
  return String(text || '')
    .replace(/[\\u200B-\\u200D\\uFEFF\\u00AD]/g, '')
    .replace(/\\u00A0/g, ' ')
    .replace(/\\*([^*]{2,48})\\*/g, '$1');
}

function htmlToCleanText_(html) {
  if (!html) return '';
  return normalizeAlertText_(
    String(html)
      .replace(/<style[\\s\\S]*?<\\/style>/gi, ' ')
      .replace(/<script[\\s\\S]*?<\\/script>/gi, ' ')
      .replace(/<head[\\s\\S]*?<\\/head>/gi, ' ')
      .replace(/<wbr\\s*\\/?>/gi, '')
      .replace(/&(?:zwnj|zwj|shy|#8203|#8204|#8205|#173|#x200b|#x200c|#x200d|#65279|#xfeff|#xad);/gi, '')
      .replace(/<\\/?(?:p|div|tr|td|th|li|h[1-6]|table|section|article|header|footer)[^>]*>/gi, '\\n')
      .replace(/<br\\s*\\/?>/gi, '\\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&(?:nbsp|#160|#xa0);/gi, ' ')
      .replace(/&#(\\d{1,5});/g, function (_, dec) {
        const code = parseInt(dec, 10);
        return code >= 32 && code <= 65535 ? String.fromCharCode(code) : '';
      })
      .replace(/&#x([0-9a-fA-F]{1,4});/g, function (_, hex) {
        const code = parseInt(hex, 16);
        return code >= 32 && code <= 65535 ? String.fromCharCode(code) : '';
      })
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&(?:ndash|mdash);/gi, '-')
  );
}

function isExcludedCandidate_(candidate) {
  const norm = String(candidate || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!norm || norm.length < 6) return true;
  if (/^AAH[A-Z0-9]{4,10}$/i.test(norm)) return true;
  if (/^PK\\d{2}[A-Z]{4}\\d{16}$/i.test(norm)) return true;
  const digits = norm.replace(/\\D/g, '');
  if (!digits) return true;
  const cleanAcct = ACCOUNT_WATCH_NUMBER.replace(/\\D/g, '');
  if (cleanAcct.length >= 10) {
    if (digits === cleanAcct || digits.slice(-10) === cleanAcct.slice(-10)) return true;
    if (cleanAcct.length >= 11 && digits.slice(-11) === cleanAcct.slice(-11)) return true;
  }
  return false;
}

function isNoiseContinuation_(chunk) {
  const up = String(chunk || '').toUpperCase().replace(/[^A-Z0-9\\-:]/g, '');
  if (!up) return true;
  if (/^PK\\d{2}/.test(up) || /^AAH/.test(up)) return true;
  if (/^(?:RS|PKR|AM|PM)/.test(up)) return true;
  if (/\\b(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\\b/.test(up)) return true;
  if (/^\\d{1,2}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\\d{2,4}$/.test(up)) return true;
  if (/^\\d{1,2}:\\d{2}/.test(up)) return true;
  if (/^\\d{1,2}-\\d{1,2}-\\d{4}$/.test(up) || /^\\d{4}-\\d{1,2}-\\d{1,2}$/.test(up)) return true;
  return false;
}

/**
 * Extracts labelled or prefixed NayaPay Transaction IDs.
 * Returns empty string if no labelled or prefixed TID is present (sent for manual review).
 */
function extractTidFromText_(haystack) {
  const clean = normalizeAlertText_(haystack);

  // Tier 1: Explicit Transaction ID label (word boundary + non-consuming lookahead)
  const labelRe =
    /\\b(?:Transaction\\s*(?:ID|No\\.?|Number|Ref(?:erence)?)|Trx\\s*(?:ID|No\\.?)|Txn\\s*(?:ID|No\\.?)|Transfer\\s*ID|Payment\\s*ID|TID|RRN|STAN|Ref(?:erence)?\\s*(?:ID|No\\.?|Number|#))(?![\\s\\/]*IBAN)[\\s:*#_|\\-\\]\\[]{0,24}(?=([\\s\\S]{1,220}))/gi;

  var m;
  while ((m = labelRe.exec(clean)) !== null) {
    const windowText = (m[1] || '')
      .split(/\\b(?:ADDITIONAL\\s+INFORMATION|AMOUNT\\s+DETAILS|TRANSACTION\\s+DETAILS|SOURCE\\s+ACC|SOURCE\\s+BANK|RAAST\\s+ID|DESTINATION|CHANNEL|VIEW\\s+YOUR|SERVICE\\s+FEE|TOTAL\\s+AMOUNT|AMOUNT\\s+RECEIVED|AMOUNT|RS\\.?|PKR|DATE|TIME|STATUS|FROM|SENDER|NOTE|FEE)\\b/i)[0]
      .trim();
    if (!windowText) continue;

    const blockLines = windowText
      .split(/\\r?\\n/)
      .map(function (s) {
        return s.replace(/^[\\s:*#_\\-\\[\\]()|.,;]+|[\\s:*#_\\-\\[\\]()|.,;]+$/g, '').trim();
      })
      .filter(Boolean);

    var candidate = '';
    var waitingForDigitsAfterPrefix = false;

    for (var bi = 0; bi < blockLines.length; bi++) {
      var line = blockLines[bi];
      if (!candidate) {
        // Handle same-line spaced/hyphenated TID parts (e.g. "TMICFBPK 281227060811215038" or "TMICFBPK281227 060811215038")
        var lineParts = line.split(/\\s+/).map(function (p) {
          return p.replace(/^[^A-Za-z0-9\\-]+|[^A-Za-z0-9\\-]+$/g, '').toUpperCase();
        }).filter(Boolean);

        if (lineParts.length > 0) {
          var firstPart = lineParts[0];
          if (/^[A-Z]{2,14}$/.test(firstPart)) {
            // Pure letter prefix on this line; check next token(s) on same or next line
            var merged = firstPart;
            var gotDigits = false;
            for (var pi = 1; pi < lineParts.length; pi++) {
              var lp = lineParts[pi].replace(/\\-/g, '');
              if (/^\\d{2,28}$/.test(lp) && !isNoiseContinuation_(lineParts[pi]) && merged.length + lp.length <= 48) {
                merged += lp;
                gotDigits = true;
              } else {
                break;
              }
            }
            if (gotDigits && /\\d{6,}/.test(merged) && !isExcludedCandidate_(merged)) {
              candidate = merged;
              if (lineParts.length === 1) continue;
              break;
            }
            if (!gotDigits && lineParts.length === 1) {
              candidate = firstPart;
              waitingForDigitsAfterPrefix = true;
              continue;
            }
          }

          var firstTok = firstPart.replace(/\\-/g, '');
          if (/^[A-Z0-9]{6,44}$/.test(firstTok) && /\\d{4,}/.test(firstTok) && !isNoiseContinuation_(firstPart)) {
            var built = firstTok;
            var consumedAll = true;
            for (var pj = 1; pj < lineParts.length; pj++) {
              var np = lineParts[pj].replace(/\\-/g, '');
              if (/^\\d{2,24}$/.test(np) && !isNoiseContinuation_(lineParts[pj]) && built.length + np.length <= 48) {
                built += np;
              } else {
                consumedAll = false;
                break;
              }
            }
            if (!isExcludedCandidate_(built)) {
              candidate = built;
              if (consumedAll) continue;
              break;
            }
          }
        }

        if (/^[\\d\\-\\s]{11,40}$/.test(line)) {
          var compact = line.replace(/[\\s\\-]+/g, '');
          if (compact.length >= 11 && !isExcludedCandidate_(compact)) {
            candidate = compact;
            break;
          }
        }
      } else {
        // Only merge wrapped numeric digit continuations onto the TID (never dates/times/amounts/IBANs!)
        var nextChunk = line.replace(/\\s+/g, '').replace(/\\-/g, '').toUpperCase();
        if (waitingForDigitsAfterPrefix) {
          if (/^\\d{6,30}$/.test(nextChunk) && !isNoiseContinuation_(line)) {
            candidate += nextChunk;
            waitingForDigitsAfterPrefix = false;
            continue;
          }
          candidate = '';
          waitingForDigitsAfterPrefix = false;
          continue;
        }
        if (/^\\d{2,20}$/.test(nextChunk) && !isNoiseContinuation_(line) && candidate.length + nextChunk.length <= 48) {
          candidate += nextChunk;
        } else {
          break;
        }
      }
    }

    if (waitingForDigitsAfterPrefix) {
      candidate = '';
    }
    if (candidate && /\\d{4,}/.test(candidate) && !isExcludedCandidate_(candidate)) {
      return candidate;
    }
  }

  // Tier 2: Direct NayaPay / Raast prefixed alphanumeric ID anywhere (e.g. TMICFBPK281227060811215038)
  // Supports up to 3 wrapped numeric fragments across whitespace/newlines.
  const prefixedRe = /\\b([A-Z]{3,14}\\d{6,26})(?:[\\r\\n\\s\\-]{1,4}(\\d{2,18}))?(?:[\\r\\n\\s\\-]{1,4}(\\d{2,18}))?\\b/g;
  const upperClean = clean.toUpperCase();
  while ((m = prefixedRe.exec(upperClean)) !== null) {
    var combined = m[1];
    if (m[2] && !isNoiseContinuation_(m[2]) && combined.length + m[2].length <= 48) {
      combined += m[2];
      if (m[3] && !isNoiseContinuation_(m[3]) && combined.length + m[3].length <= 48) {
        combined += m[3];
      }
    }
    if (!isExcludedCandidate_(combined) && combined.length <= 48) {
      return combined;
    }
  }

  return '';
}

function pickBestTid_(tidA, tidB) {
  if (!tidA) return tidB || '';
  if (!tidB) return tidA || '';
  const digitsA = String(tidA).replace(/\\D/g, '').length;
  const digitsB = String(tidB).replace(/\\D/g, '').length;
  // Prefer complete (11+ digit) TIDs over truncated fragments
  if (digitsB >= 11 && digitsA < 11) return tidB;
  if (digitsA >= 11 && digitsB < 11) return tidA;
  if (digitsB !== digitsA) return digitsB > digitsA ? tidB : tidA;
  const aHasLetters = /[A-Z]/i.test(tidA);
  const bHasLetters = /[A-Z]/i.test(tidB);
  if (bHasLetters && !aHasLetters) return tidB;
  if (aHasLetters && !bHasLetters) return tidA;
  return tidB.length > tidA.length ? tidB : tidA;
}

function extractPaymentFields_(subject, plainBody, htmlBody) {
  const cleanPlain = normalizeAlertText_(plainBody || '');
  const cleanHtml = htmlToCleanText_(htmlBody || '');
  const rawHaystack = (subject || '') + '\\n' + cleanPlain + (cleanHtml ? '\\n' + cleanHtml : '');

  // 1. Amount Received / Total Amount from NayaPay email body
  var amountPkr = null;
  const highPriorityAmtPatterns = [
    /Amount\\s+Received[\\s:*\\-]{0,18}(?:PKR|Rs\\.?)\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)/i,
    /Total\\s+Amount[\\s:*\\-]{0,18}(?:PKR|Rs\\.?)\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?)/i,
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

  // 2. Transaction ID: inspect plain body and cleaned HTML body separately, then pick strongest
  const tidFromPlain = extractTidFromText_((subject || '') + '\\n' + cleanPlain);
  const tidFromHtml = cleanHtml ? extractTidFromText_((subject || '') + '\\n' + cleanHtml) : '';
  const tid = pickBestTid_(tidFromPlain, tidFromHtml);

  // 3. Extract trailing 11 numeric digits from TID
  const tidDigits = tid.replace(/\\D/g, '');
  const tidLast11 = tidDigits.length >= 11 ? tidDigits.slice(-11) : '';

  // 4. Match AAHORA order reference code (AAH-XXXXXX)
  var refCode = '';
  const refMatch = rawHaystack.match(/\\b(AAH-[A-Z0-9]{4,10})\\b/i);
  if (refMatch && refMatch[1]) {
    refCode = refMatch[1].toUpperCase();
  }

  // 5. Extract sender title, bank, and channel (NayaPay ADDITIONAL INFORMATION fields)
  var srcTitle = '';
  var srcBank = '';
  var channel = '';
  const titleMatch = rawHaystack.match(/Source\\s*Acc\\.?\\s*Title[\\s:*\\-]{0,12}([^\\r\\n]{2,60})/i);
  if (titleMatch && titleMatch[1]) srcTitle = titleMatch[1].trim();
  const bankMatch = rawHaystack.match(/Source\\s*Bank[\\s:*\\-]{0,12}([^\\r\\n]{2,60})/i);
  if (bankMatch && bankMatch[1]) srcBank = bankMatch[1].trim();
  const channelMatch = rawHaystack.match(/Channel[\\s:*\\-]{0,12}([^\\r\\n]{2,40})/i);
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

  const subj = String(subject || '').match(/You got Rs\\.?\\s*([0-9][0-9,]*(?:\\.[0-9]{1,2})?) from (.+?)(?:\\s*🎉|$)/i);
  if (subj) {
    amountPkr = parseFloat(subj[1].replace(/,/g, ''));
    if (!senderName) senderName = subj[2].trim();
  }

  const preferredText = (tidFromHtml && tidFromHtml === tid && cleanHtml) ? cleanHtml : (cleanPlain || cleanHtml);

  return {
    amountPkr: amountPkr,
    tid: tid,
    tidLast11: tidLast11,
    refCode: refCode,
    senderName: senderName.slice(0, 120),
    cleanSnippet: preferredText.replace(/\\s+/g, ' ').trim(),
  };
}

function pruneOldDoneProperties_(props) {
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const all = props.getProperties();
  for (var key in all) {
    if (Object.prototype.hasOwnProperty.call(all, key) && key.indexOf('done_') === 0) {
      var ts = Number(all[key]);
      if (!ts || ts < cutoff) {
        props.deleteProperty(key);
      }
    }
  }
}

function syncThreads_(threads, force) {
  const props = PropertiesService.getScriptProperties();
  pruneOldDoneProperties_(props);

  var label = GmailApp.getUserLabelByName(GMAIL_LABEL_NAME);
  if (!label) {
    label = GmailApp.createLabel(GMAIL_LABEL_NAME);
  }

  for (var t = 0; t < threads.length; t++) {
    const thread = threads[t];
    const messages = thread.getMessages();

    for (var m = 0; m < messages.length; m++) {
      const msg = messages[m];
      if (!isGenuineNayaPay_(msg)) continue;

      const msgId = msg.getId();
      const doneKey = 'done_' + msgId;
      if (!force && props.getProperty(doneKey)) continue;

      const subject = msg.getSubject() || '';
      const from = msg.getFrom() || '';
      const rawPlain = msg.getPlainBody() || '';
      const rawHtml = msg.getBody() || '';
      const extracted = extractPaymentFields_(subject, rawPlain, rawHtml);

      try {
        const result = postSignedToAahora_({
          event: 'gmail_payment',
          gmailMessageId: msgId,
          from: from.slice(0, 220),
          subject: subject.slice(0, 280),
          receivedAt: msg.getDate().toISOString(),
          extractedAmountPkr: extracted.amountPkr,
          extractedTid: extracted.tid,
          extractedTidLast11: extracted.tidLast11,
          extractedReference: extracted.refCode,
          extractedSender: extracted.senderName,
          snippet: extracted.cleanSnippet.slice(0, 3800),
        });

        props.setProperty(doneKey, String(Date.now()));
        Logger.log('Processed NayaPay Alert (' + subject + ') TID=' + extracted.tid + ' -> ' + JSON.stringify(result));
      } catch (err) {
        Logger.log('Failed to sync NayaPay email (' + subject + '): ' + err);
      }
    }

    thread.addLabel(label);
  }
}

/**
 * Inspects NayaPay Gmail payment alerts (only NayaPay is supported)
 * and forwards DKIM-verified payment details securely to AAHORA.
 */
function checkPaymentEmails() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(0)) {
    return;
  }
  try {
    const query = 'from:service@nayapay.com subject:"You got Rs" newer_than:5d';
    const threads = GmailApp.search(query, 0, 40);
    if (!threads.length) {
      return;
    }
    syncThreads_(threads, false);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Optional one-click rescan of NayaPay payment emails from the past 2 days
 * (only NayaPay is supported) to backfill or re-sync processed alerts on AAHORA.
 */
function rescanRecentPaymentEmails() {
  const query = 'from:service@nayapay.com subject:"You got Rs" newer_than:2d';
  const threads = GmailApp.search(query, 0, 25);
  if (!threads.length) {
    Logger.log('No recent NayaPay payment threads found in the last 2 days.');
    return;
  }
  syncThreads_(threads, true);
}
`;
}



// Only open the short-lived, console-side status page. Keep the phone URL in the QR code.
export function openPairingStatus(code, linking, now = Date.now()) {
  if (!(code?.expires > now)) return 'Get a new pairing code first.';
  const url = code.approvalUrl;
  if (typeof url !== 'string' || !/^https:\/\/overdriveps5\.dev\/connect\/approve#[A-Za-z0-9_-]{43}$/.test(url))
    return 'The service did not provide a console page. Use the QR code or PIN on your device.';
  try {
    if (linking.openURL(url)) return '';
  } catch {}
  return 'The PS5 browser could not open. The QR code and PIN still work on your device.';
}

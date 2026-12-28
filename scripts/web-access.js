// Local single-player test controls only. No account, network request or server-side permission.
window.verifyGameCode = async function (value) {
  if (!window.crypto || !window.crypto.subtle) return false;
  const bytes = new TextEncoder().encode(value);
  const digest = await window.crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return hex === '__DIGEST__';
};

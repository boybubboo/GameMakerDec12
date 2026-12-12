import React, { useEffect, useState } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import bundledPasswordConfig from '../../data/appPasswordHash.json';

const STORAGE_HASH_KEY = 'adventure_maker_password_sha256_v1';
const SESSION_UNLOCKED_KEY = 'adventure_maker_unlocked_v1';

function sha256FallbackHex(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const W = new Uint32Array(64);
  const rotr = (v: number, n: number) => (v >>> n) | (v << (32 - n));

  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }
  return Array.from(H)
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

async function sha256Hex(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    try {
      const encoder = new TextEncoder();
      const data = encoder.encode(text);
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      return sha256FallbackHex(text);
    }
  }
  return sha256FallbackHex(text);
}

export function AppPasswordGate({ children }: { children: React.ReactNode }) {
  const bundledHash =
    typeof bundledPasswordConfig?.passwordSha256 === 'string'
      ? bundledPasswordConfig.passwordSha256.trim().toLowerCase()
      : '';

  const [storedHash, setStoredHash] = useState<string | null>(() => {
    if (bundledHash) return bundledHash;
    try {
      return localStorage.getItem(STORAGE_HASH_KEY);
    } catch {
      return null;
    }
  });

  const [unlocked, setUnlocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(SESSION_UNLOCKED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedHash, setGeneratedHash] = useState<string>('');
  const [copiedHash, setCopiedHash] = useState(false);

  const isSetupMode = !storedHash;

  // Sync with server-side bundled hash file so the password persists into published builds for all visitors
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/auth/status');
        if (res.ok) {
          const data = (await res.json()) as {
            hasPassword?: boolean;
            passwordSha256?: string;
          };
          const serverHash =
            typeof data.passwordSha256 === 'string' ? data.passwordSha256.trim().toLowerCase() : '';
          if (serverHash) {
            if (!cancelled) {
              setStoredHash(serverHash);
              try {
                localStorage.setItem(STORAGE_HASH_KEY, serverHash);
              } catch {
                // ignore
              }
            }
            return;
          }
        }
      } catch {
        // ignore network errors
      }

      // If the user already saved a hash locally, persist it to the server's bundled JSON file automatically
      let localHash = '';
      try {
        localHash = (localStorage.getItem(STORAGE_HASH_KEY) ?? '').trim().toLowerCase();
      } catch {
        // ignore
      }
      if (/^[a-f0-9]{64}$/.test(localHash)) {
        try {
          await fetch('/api/auth/setup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ passwordSha256: localHash }),
          });
        } catch {
          // ignore
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (isSetupMode && password.length > 0) {
      sha256Hex(password).then((h) => {
        if (!cancelled) setGeneratedHash(h);
      });
    } else {
      setGeneratedHash('');
    }
    return () => {
      cancelled = true;
    };
  }, [password, isSetupMode]);

  if (unlocked && storedHash) {
    return <>{children}</>;
  }

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!password) {
      setError('Please enter your password.');
      return;
    }
    try {
      const inputHash = await sha256Hex(password);
      if (inputHash === storedHash) {
        try {
          sessionStorage.setItem(SESSION_UNLOCKED_KEY, 'true');
        } catch {
          // ignore storage errors
        }
        setPassword('');
        setUnlocked(true);
      } else {
        setError('Incorrect password. Please try again.');
      }
    } catch {
      setError('Unable to verify password in this browser context. Please refresh and try again.');
    }
  };

  const handleSetupPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 3) {
      setError('Please enter a password of at least 3 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    const hash = await sha256Hex(password);
    try {
      localStorage.setItem(STORAGE_HASH_KEY, hash);
      sessionStorage.setItem(SESSION_UNLOCKED_KEY, 'true');
    } catch {
      // ignore storage errors
    }
    try {
      await fetch('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passwordSha256: hash }),
      });
    } catch {
      // ignore network errors
    }
    setStoredHash(hash);
    setPassword('');
    setConfirmPassword('');
    setUnlocked(true);
  };

  const handleCopyHash = async () => {
    if (!generatedHash) return;
    try {
      await navigator.clipboard.writeText(generatedHash);
      setCopiedHash(true);
      window.setTimeout(() => setCopiedHash(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950 text-stone-100 p-4">
      <div className="w-full max-w-md rounded-2xl border border-stone-800 bg-stone-900/95 p-6 shadow-2xl">
        <div className="flex items-center gap-3 mb-5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
            {isSetupMode ? <KeyRound className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-stone-100">
              {isSetupMode ? 'Set App Password' : 'Enter App Password'}
            </h1>
            <p className="text-xs text-stone-400">
              {isSetupMode
                ? 'Type your password in the masked field below to encrypt and lock the app.'
                : 'This application is password protected.'}
            </p>
          </div>
        </div>

        {isSetupMode ? (
          <form onSubmit={handleSetupPassword} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                New Password (Encrypted Input)
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError(null);
                  }}
                  placeholder="Enter password..."
                  autoFocus
                  autoComplete="new-password"
                  className="w-full select-text rounded-xl border border-stone-700 bg-stone-950 px-3.5 py-2.5 pr-10 text-sm text-stone-100 placeholder-stone-500 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-200 p-1"
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                Confirm Password
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setError(null);
                }}
                placeholder="Confirm password..."
                autoComplete="new-password"
                className="w-full select-text rounded-xl border border-stone-700 bg-stone-950 px-3.5 py-2.5 text-sm text-stone-100 placeholder-stone-500 focus:border-amber-500 focus:outline-none"
              />
            </div>

            {generatedHash && (
              <div className="rounded-xl border border-stone-800 bg-stone-950/90 p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-400/90 flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Encrypted SHA-256 Hash
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyHash}
                    className="inline-flex items-center gap-1 rounded-lg bg-stone-800 hover:bg-stone-700 px-2 py-1 text-[11px] font-medium text-stone-200 transition-colors"
                  >
                    {copiedHash ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy Hash
                      </>
                    )}
                  </button>
                </div>
                <p className="font-mono text-[11px] text-stone-400 break-all select-all">
                  {generatedHash}
                </p>
              </div>
            )}

            {error && (
              <p className="text-xs font-medium text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="w-full rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold py-2.5 text-sm transition-colors shadow-lg shadow-amber-500/10"
            >
              Save Password & Enter App
            </button>
          </form>
        ) : (
          <form onSubmit={handleUnlock} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError(null);
                  }}
                  placeholder="Enter password..."
                  autoFocus
                  autoComplete="current-password"
                  className="w-full select-text rounded-xl border border-stone-700 bg-stone-950 px-3.5 py-2.5 pr-10 text-sm text-stone-100 placeholder-stone-500 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-200 p-1"
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <p className="text-xs font-medium text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="w-full rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold py-2.5 text-sm transition-colors shadow-lg shadow-amber-500/10"
            >
              Unlock App
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

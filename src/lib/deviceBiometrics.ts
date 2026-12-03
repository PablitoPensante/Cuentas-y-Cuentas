const CREDENTIAL_KEY = "cuentas:device-biometric-credential";

function randomBytes(length = 32) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function toBase64Url(bytes: Uint8Array) {
  let binary = "";
  bytes.forEach((byte) => (binary += String.fromCharCode(byte)));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value: string) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export function deviceBiometricsSupported() {
  return typeof window !== "undefined" && "PublicKeyCredential" in window;
}

function credentialKey(userId: string) {
  return `${CREDENTIAL_KEY}:${userId}`;
}

export function hasDeviceBiometricCredential(userId: string) {
  return Boolean(localStorage.getItem(credentialKey(userId)));
}

export async function registerDeviceBiometric(userId: string, displayName: string) {
  if (!deviceBiometricsSupported()) throw new Error("Este dispositivo no admite WebAuthn.");
  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: randomBytes(),
      rp: { name: "Cuentas y Cuentas", id: window.location.hostname },
      user: {
        id: new TextEncoder().encode(userId).slice(0, 64),
        name: displayName,
        displayName,
      },
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        residentKey: "discouraged",
        userVerification: "required",
      },
      timeout: 60000,
      attestation: "none",
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error("No se creó la credencial del dispositivo.");
  localStorage.setItem(credentialKey(userId), toBase64Url(new Uint8Array(credential.rawId)));
}

export async function verifyDeviceBiometric(userId: string) {
  const encodedId = localStorage.getItem(credentialKey(userId));
  if (!encodedId) return false;
  const credential = await navigator.credentials.get({
    publicKey: {
      challenge: randomBytes(),
      allowCredentials: [
        {
          id: fromBase64Url(encodedId),
          type: "public-key",
          transports: ["internal"],
        },
      ],
      userVerification: "required",
      timeout: 60000,
    },
  });
  return Boolean(credential);
}

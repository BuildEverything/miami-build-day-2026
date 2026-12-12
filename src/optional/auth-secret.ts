// Derived from SessionBuddie e68fbf34196cbd86d8d10364b349e89598ac0cd8 frontend/src/lib/auth/auth-secret.ts. Root LICENSE retained.
export function readAuthSecret(value = process.env.NEXTAUTH_SECRET): string | null {
  const secret = value?.trim();
  return secret ? secret : null;
}

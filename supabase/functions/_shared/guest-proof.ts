/**
 * A guest cannot re-enter a password. Require an independent device credential for
 * step-up instead. Only its public commitment enters app_metadata / the JWT. Neither
 * a copied session nor editable user_metadata is sufficient to prove possession.
 */
export function isGuestProof(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

export async function hashGuestProof(proof: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(proof));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

// Only pass app_metadata returned by auth.getUser() for the verified caller.
export async function verifyGuestProof(
  metadata: Record<string, unknown> | undefined,
  req: Pick<Request, 'json'>,
): Promise<boolean> {
  if (metadata?.guest !== true || !isGuestProof(metadata.guest_proof_hash)) return false;
  try {
    const body = await req.json();
    // The expected hash is already visible in the caller's JWT, not itself a secret.
    return isGuestProof(body?.guestProof) &&
      await hashGuestProof(body.guestProof) === metadata.guest_proof_hash;
  } catch {
    return false;
  }
}

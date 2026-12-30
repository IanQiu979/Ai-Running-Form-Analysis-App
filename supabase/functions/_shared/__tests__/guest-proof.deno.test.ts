import { hashGuestProof, verifyGuestProof } from '../guest-proof.ts';

Deno.test('delete step-up requires a verified guest and the independent device credential', async () => {
  const proof = 'ab'.repeat(32);
  const commitment = await hashGuestProof(proof);
  const metadata = { guest: true, guest_proof_hash: commitment };
  const request = (guestProof: unknown) => ({ json: () => Promise.resolve({ guestProof }) });
  if (!await verifyGuestProof(metadata, request(proof))) throw new Error('valid proof rejected');
  for (const value of [undefined, null, {}, proof.slice(1), 'cd'.repeat(32), commitment]) {
    if (await verifyGuestProof(metadata, request(value))) throw new Error('wrong credential accepted');
  }
  for (const untrusted of [undefined, {}, { ...metadata, guest: false }, { guest: true }]) {
    if (await verifyGuestProof(untrusted, request(proof))) throw new Error('missing verified guest');
  }
  if (await verifyGuestProof(metadata, { json: () => Promise.reject(new Error('bad JSON')) })) {
    throw new Error('malformed body accepted');
  }
});

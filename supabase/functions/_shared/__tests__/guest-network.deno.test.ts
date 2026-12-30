import { guestNetwork } from '../guest-network.ts';

function check(inputs: (string | null)[], expected: string) {
  for (const input of inputs) {
    if (guestNetwork(input) !== expected) throw new Error(`Unexpected network for ${input}`);
  }
}

Deno.test('guest reservation uses one canonical bucket per IPv4 address', () => {
  check(['192.0.2.1', '192.000.002.001:80', '::ffff:192.0.2.1', '[::FFFF:c000:201]:443'], '192.0.2.1');
  check(['192.0.2.2'], '192.0.2.2');
});

Deno.test('guest reservation groups IPv6 hosts by /64 across representations', () => {
  check(['2001:DB8::1', '[2001:db8::2]:443', '2001:0db8:0:0:123:456:789:abc'], '2001:db8:0:0::/64');
  check(['2001:db8:0:1::'], '2001:db8:0:1::/64');
  check(['::1', '::'], '0:0:0:0::/64');
});

Deno.test('invalid guest addresses cannot generate arbitrary buckets', () => {
  check([null, '', 'random', '::1@host', '999.0.0.1', '::::', '::1, ::2'], 'unknown');
});

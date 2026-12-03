// Keep the drop marker out of the remote shell without splitting ordinary UTF-8 into byte writes.
function splitMarker(input, marker) {
  const at = input.indexOf(marker);
  if (at >= 0) return { forward: input.subarray(0, at), pending: Buffer.alloc(0), drop: true };
  let hold = Math.min(input.length, marker.length - 1);
  while (hold && !input.subarray(input.length - hold).equals(marker.subarray(0, hold))) hold--;
  return { forward: input.subarray(0, input.length - hold), pending: input.subarray(input.length - hold), drop: false };
}
module.exports = { splitMarker };
if (require.main === module) {
  const assert = require('node:assert/strict'), marker = Buffer.from('R07_DROP_TRANSPORT');
  const text = Buffer.from("printf 'Tiếng Việt 🚀'\r");
  const whole = splitMarker(text, marker);
  assert.deepEqual(whole.forward, text); assert.equal(whole.pending.length, 0); assert(!whole.drop);
  for (let cut = 1; cut < marker.length; cut++) {
    const first = splitMarker(Buffer.concat([text, marker.subarray(0, cut)]), marker);
    assert.deepEqual(first.forward, text); assert(!first.drop);
    const second = splitMarker(Buffer.concat([first.pending, marker.subarray(cut), Buffer.from('\r')]), marker);
    assert(second.drop); assert.equal(second.forward.length, 0);
  }
  const mismatch = splitMarker(Buffer.from('R07_DROP_X\r'), marker);
  assert.equal(mismatch.forward.toString(), 'R07_DROP_X\r'); assert(!mismatch.drop);
  console.log('Marker boundary/Unicode forwarding checks passed');
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../core.mjs';

// Authored synthetic JSON: no downloaded market response or real price fixture.
const MINT = 'A'.repeat(32);
const OTHER = 'B'.repeat(32);
const THIRD = 'C'.repeat(32);

function pool({
  address = 'D'.repeat(32),
  baseMint = MINT,
  quoteMint = OTHER,
  basePrice = '1.2500',
  quotePrice = '2.5000',
  attributes = {},
} = {}) {
  return {
    id: `solana_${address}`,
    type: 'pool',
    attributes: {
      address,
      base_token_price_usd: basePrice,
      quote_token_price_usd: quotePrice,
      ...attributes,
    },
    relationships: {
      base_token: { data: { id: `solana_${baseMint}`, type: 'token' } },
      quote_token: { data: { id: `solana_${quoteMint}`, type: 'token' } },
    },
  };
}

function token(mint, symbol) {
  return {
    id: `solana_${mint}`,
    type: 'token',
    attributes: { address: mint, symbol },
  };
}

function payload(data, included = [
  token(MINT, 'TARGET'), token(OTHER, 'OTHER'), token(THIRD, 'THIRD'),
]) {
  return { data, included };
}

function fields(value, names) {
  return Object.fromEntries(names.map(name => [name, value[name]]));
}

const ROW_FIELDS = ['address', 'side', 'priceUsd', 'baseSymbol', 'quoteSymbol', 'status'];
const DIAGNOSTIC_FIELDS = ['total', 'matched', 'quoteSide', 'excluded'];

test('base-side selection preserves the exact source decimal instead of rounding it', () => {
  const address = 'E'.repeat(32);
  const price = '1.230000000000000001';
  const result = analyze(payload([
    pool({ address, basePrice: price, quotePrice: '98765.4321' }),
  ]), MINT);

  assert.equal(result.rows.length, 1);
  assert.deepEqual(fields(result.rows[0], ROW_FIELDS), {
    address,
    side: 'base',
    priceUsd: price,
    baseSymbol: 'TARGET',
    quoteSymbol: 'OTHER',
    status: 'ok',
  });
  assert.deepEqual(fields(result.diagnostics, DIAGNOSTIC_FIELDS), {
    total: 1, matched: 1, quoteSide: 0, excluded: 0,
  });
});

test('quote-side selection uses the quote token USD price and its relationship identity', () => {
  const quotePrice = '0.0000000456700';
  const result = analyze(payload([
    pool({ baseMint: OTHER, quoteMint: MINT, basePrice: '199.99', quotePrice }),
  ]), MINT);

  assert.equal(result.rows[0].side, 'quote');
  assert.equal(result.rows[0].status, 'ok');
  assert.equal(result.rows[0].priceUsd, quotePrice);
  assert.equal(result.rows[0].baseSymbol, 'OTHER');
  assert.equal(result.rows[0].quoteSymbol, 'TARGET');
  assert.deepEqual(fields(result.diagnostics, DIAGNOSTIC_FIELDS), {
    total: 1, matched: 1, quoteSide: 1, excluded: 0,
  });
});

test('identical symbols on different mints cannot create an identity match', () => {
  const result = analyze(payload([
    pool({ address: 'F'.repeat(32), baseMint: OTHER, quoteMint: THIRD }),
    pool({ address: 'G'.repeat(32), baseMint: OTHER, quoteMint: MINT, quotePrice: '7.700' }),
  ], [token(THIRD, 'SAME'), token(MINT, 'SAME'), token(OTHER, 'SAME')]), MINT);

  assert.equal(result.rows[0].side, 'unrelated');
  assert.equal(result.rows[0].status, 'unrelated');
  assert.equal(result.rows[0].priceUsd, null);
  assert.equal(result.rows[1].side, 'quote');
  assert.equal(result.rows[1].priceUsd, '7.700');
  assert.equal(result.rows[1].baseSymbol, 'SAME');
  assert.equal(result.rows[1].quoteSymbol, 'SAME');
  assert.equal(result.diagnostics.total, 2);
  assert.equal(result.diagnostics.excluded, 1);
});

test('both matching relationships are ambiguous and neither matching is unrelated', () => {
  const result = analyze(payload([
    pool({ address: 'H'.repeat(32), baseMint: MINT, quoteMint: MINT }),
    pool({ address: 'J'.repeat(32), baseMint: OTHER, quoteMint: THIRD }),
  ]), MINT);

  assert.deepEqual(result.rows.map(({ side, status, priceUsd }) => ({ side, status, priceUsd })), [
    { side: 'ambiguous', status: 'ambiguous', priceUsd: null },
    { side: 'unrelated', status: 'unrelated', priceUsd: null },
  ]);
  assert.equal(result.diagnostics.total, 2);
  assert.equal(result.diagnostics.excluded, 2);
});

test('missing, null, empty, zero, negative and nonfinite prices never fall back to the opposite side', () => {
  const invalidPrices = [undefined, null, '', '0', '-0.5', 'NaN', 'Infinity', '1e9999'];
  const data = invalidPrices.map((basePrice, index) => pool({
    address: 'K'.repeat(31) + 'ABCDEFGH'[index],
    basePrice,
    quotePrice: '42.75',
  }));
  // Omit the property entirely for the missing-value case.
  delete data[0].attributes.base_token_price_usd;
  const result = analyze(payload(data), MINT);

  assert.equal(result.rows.length, invalidPrices.length);
  for (const row of result.rows) {
    assert.equal(row.side, 'base');
    assert.equal(row.status, 'missing_price');
    assert.equal(row.priceUsd, null);
  }
  assert.equal(result.diagnostics.total, invalidPrices.length);
  assert.equal(result.diagnostics.excluded, invalidPrices.length);
});

test('untrusted source text stays data without execution, fetching or input mutation', () => {
  const marker = '__mintAwareEvidenceExecuted';
  const previousMarker = Object.getOwnPropertyDescriptor(globalThis, marker);
  const previousFetch = globalThis.fetch;
  let fetchCalls = 0;
  const symbol = `<img src=x onerror="globalThis.${marker}=true">`;
  const maliciousPrice = `1;globalThis.${marker}=true`;
  const input = payload([
    pool({ basePrice: maliciousPrice, attributes: { website: 'https://example.invalid/do-not-fetch' } }),
  ], [token(MINT, symbol), token(OTHER, 'OTHER')]);
  const originalInput = structuredClone(input);

  try {
    Object.defineProperty(globalThis, marker, { value: false, writable: true, configurable: true });
    globalThis.fetch = async () => {
      fetchCalls += 1;
      return { ok: false, json: async () => ({}) };
    };
    const result = analyze(input, MINT);

    assert.equal(result.rows[0].baseSymbol, symbol);
    assert.equal(result.rows[0].priceUsd, null);
    assert.equal(result.rows[0].status, 'missing_price');
    assert.equal(globalThis[marker], false);
    assert.equal(fetchCalls, 0);
    assert.deepEqual(input, originalInput);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousMarker) Object.defineProperty(globalThis, marker, previousMarker);
    else delete globalThis[marker];
  }
});

test('pool creation dates do not become fabricated quote freshness or update timestamps', () => {
  const result = analyze(payload([
    pool({ attributes: { created_at: '2020-01-01T00:00:00Z', pool_created_at: '2020-01-01T00:00:00Z' } }),
  ]), MINT);

  assert.equal(result.rows[0].status, 'ok');
  const fabricatedFreshnessKeys = new Set([
    'updatedAt', 'updated_at', 'lastUpdated', 'last_updated',
    'freshness', 'fresh', 'asOf', 'as_of', 'observedAt', 'fetchedAt',
  ]);
  function assertNoFabricatedFreshness(value) {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      assert.ok(!fabricatedFreshnessKeys.has(key), `Unexpected freshness field: ${key}`);
      assertNoFabricatedFreshness(child);
    }
  }
  assertNoFabricatedFreshness(result);
});

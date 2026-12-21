import {test} from 'node:test';
import assert from 'node:assert/strict';
import {formatShelfLife} from '../lib/catalogue.ts';
test('master day values convert to years and months without losing the original',()=>{
  assert.equal(formatShelfLife('365'),'1 year (12 months) · 365 days, assumed');
  assert.equal(formatShelfLife('730'),'2 years (24 months) · 730 days, assumed');
  assert.equal(formatShelfLife('1095'),'3 years (36 months) · 1095 days, assumed');
  assert.equal(formatShelfLife('910'),'Approx. 2 years 6 months (30 months) · 910 days, assumed');
  assert.equal(formatShelfLife('335'),'Approx. 0 years 11 months (11 months) · 335 days, assumed');
});
test('explicit units are supported without assuming a unit',()=>{
  assert.equal(formatShelfLife('18 months'),'1 year 6 months (18 months) · 18 months');
  assert.equal(formatShelfLife('1.5 years'),'1 year 6 months (18 months) · 1.5 years');
  assert.equal(formatShelfLife('365 days'),'1 year (12 months) · 365 days');
});
test('missing or unrecognized data is not fabricated',()=>{
  assert.equal(formatShelfLife(null),'Not recorded');
  assert.equal(formatShelfLife(''),'Not recorded');
  assert.equal(formatShelfLife('Unknown'),'Unknown (verify unit)');
  assert.equal(formatShelfLife('-1'),'-1 (verify unit)');
});

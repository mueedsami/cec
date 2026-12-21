import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliseQuery, price, safeImageUrl } from '../lib/catalogue.ts';
test('search normalizes basic Bangla/Banglish synonyms',()=>{assert.equal(normaliseQuery(' ডাভ  শ্যাম্পু '),'dove shampoo');assert.equal(normaliseQuery('Dove shampu 170ml'),'dove shampoo 170ml')});
test('search preserves SKU and has length limit',()=>{assert.equal(normaliseQuery('66311101'),'66311101');assert.equal(normaliseQuery('a'.repeat(220)).length,200)});
test('missing price is not zero',()=>{assert.equal(price(null),'Not recorded');assert.match(price(0),/0/)});
test('image links use safe verified Drive hosts',()=>{assert.equal(safeImageUrl('javascript:alert(1)'),null);assert.equal(safeImageUrl('https://drive.google.com.evil.test/abc'),null);assert.match(safeImageUrl('https://drive.google.com/file/d/a/view'),/^https:\/\/drive.google.com/);});

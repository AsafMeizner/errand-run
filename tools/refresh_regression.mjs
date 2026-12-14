import assert from 'node:assert/strict';
import { App } from '../out/hub/script.js';

const page = App.page;
page.render = () => {};
const original = { name: 'Bakery', lat: 32.818, lon: 34.988, openMinute: 480, closeMinute: 1080, pickupDeadlineMinute: 1020, serviceMinutes: 5 };
page.readPeer = async () => original;
const first = await page.planFor(['bakery'], '09:00', 'home_north');
assert.equal(first.ok, true);
assert.equal(page.shops.has('bakery'), true);
const version = page.version;
page.readPeer = async () => { throw new Error('site unavailable'); };
const second = await page.planFor(['bakery'], '09:00', 'home_north');
assert.equal(second.ok, false);
assert.match(second.reason, /site unavailable/);
assert.equal(page.shops.has('bakery'), false);
assert.equal(page.version, version);
assert.match(page.state().peers.find(p => p.id === 'bakery').unavailable, /site unavailable/);
console.log('Failed refresh removes cached shop and refuses a new plan.');

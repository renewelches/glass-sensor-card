// Minimal DOM/HA mocks to smoke-test the card rendering in Node (test only).
'use strict';
class FakeEl {
  constructor(tag) {
    this.tagName = (tag || 'div').toUpperCase();
    this.children = [];
    this.style = { setProperty() {} };
    this._classes = new Set();
    this.classList = {
      toggle: (c, f) => { const on = f === undefined ? !this._classes.has(c) : !!f; if (on) this._classes.add(c); else this._classes.delete(c); return on; },
      add: (c) => this._classes.add(c),
      remove: (c) => this._classes.delete(c),
      contains: (c) => this._classes.has(c),
    };
    this._attrs = {};
    this._listeners = {};
    this.innerHTML = '';
    this.textContent = '';
    this.value = '';
    this.hidden = false;
    this.clientWidth = 800;
    this.scrollHeight = 0;
  }
  setAttribute(k, v) { this._attrs[k] = String(v); }
  getAttribute(k) { return this._attrs[k]; }
  appendChild(c) { this.children.push(c); return c; }
  addEventListener(t, f) { (this._listeners[t] = this._listeners[t] || []).push(f); }
  removeEventListener() {}
  dispatchEvent(ev) {
    (this._listeners[ev.type] || []).forEach((f) => f.call(this, ev));
    return true;
  }
  focus() {}
  querySelector(sel) { return null; }
  contains(node) { return node === this; }
  get firstElementChild() { return this.children[0] || null; }
  set id(v) { this._id = v; }
  get id() { return this._id; }
  set innerHTML(v) {
    this._html = String(v);
    this._byId = new Map();
    (this._html.match(/id="([^"]+)"/g) || []).forEach((m) => {
      const id = m.slice(4, -1);
      const el = new FakeEl();
      el.id = id;
      this._byId.set(id, el);
    });
  }
  get innerHTML() { return this._html || ''; }
}
class FakeShadowRoot {
  constructor() { this._byId = new Map(); this._html = ''; }
  set innerHTML(v) {
    this._html = String(v);
    this._byId.clear();
    (this._html.match(/id="([^"]+)"/g) || []).forEach((m) => {
      const id = m.slice(4, -1);
      this._byId.set(id, new FakeEl());
    });
  }
  get innerHTML() { return this._html; }
  getElementById(id) { return this._byId.get(id) || null; }
  querySelectorAll() { return []; }
}
class FakeHTMLElement {
  constructor() {
    this._sr = new FakeShadowRoot();
    this.attachShadow = () => this._sr;
    this._listeners = {};
  }
  get shadowRoot() { return this._sr; }
  get isConnected() { return true; }
  connectedCallback() {}
  disconnectedCallback() {}
  addEventListener(t, f) { (this._listeners[t] = this._listeners[t] || []).push(f); }
  removeEventListener() {}
  dispatchEvent(ev) {
    (this._listeners[ev.type] || []).forEach((f) => f.call(this, ev));
    return true;
  }
  setAttribute() {}
}
const defined = {};
global.customElements = {
  define(name, cls) { defined[name] = cls; },
  get(name) { return defined[name]; },
  whenDefined(name) { return new Promise((res) => setTimeout(res, 100)); },
};
global.HTMLElement = FakeHTMLElement;
global.CustomEvent = class CustomEvent { constructor(t, o) { this.type = t; Object.assign(this, o); } };
global.ResizeObserver = class { observe() {} disconnect() {} };
global.requestAnimationFrame = (f) => setTimeout(f, 0);
global.window = globalThis;
global.document = {
  createElement: (t) => (defined[t] ? new defined[t]() : new FakeEl(t)),
  querySelector: () => null,
  head: new FakeEl('head'),
};
// ha-card / ha-icon are referenced from the card template; define dummies
['ha-card', 'ha-icon'].forEach((t) => {
  if (!defined[t]) defined[t] = class extends FakeHTMLElement {};
});

// ---- the card under test ----
require('../dist/glass-sensor-card.js');

const Card = defined['glass-sensor-card'];
const results = [];
function check(name, ok) {
  results.push([name, !!ok]);
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name);
}
const S = (state, unit, device_class) => ({ state, attributes: { friendly_name: 'Room sensor', unit_of_measurement: unit, device_class } });

function makeCard(states, cfg, extra) {
  const card = new Card();
  card.setConfig(cfg);
  const hass = Object.assign({ states }, extra);
  card.hass = hass;
  const $ = (id) => card.shadowRoot.getElementById(id);
  return { card, hass, $, html: () => card.shadowRoot.innerHTML };
}

// ---- temperature + humidity only ----
{
  const { card, $, html, hass } = makeCard(
    { 'sensor.t': S('70.5', '°F'), 'sensor.h': S('45', '%') },
    { temperature: 'sensor.t', humidity: 'sensor.h' });
  check('shows both readings with the entity unit', $('v_temperature').textContent === '70.5' && $('u_temperature').textContent === '°F' && $('u_humidity').textContent === '%');
  check('unconfigured sensors take no space', !html().includes('class="extra"') && !html().includes('r_co2') && !html().includes('r_battery'));
  check('no subtitle without air quality sensors', $('st').hidden === true);
  check('getCardSize is 3', card.getCardSize() === 3);
  const events = [];
  card.addEventListener('hass-more-info', (e) => events.push(e));
  $('r_humidity').dispatchEvent({ type: 'click' });
  check('tapping a reading opens more-info', events.length === 1 && events[0].detail.entityId === 'sensor.h' && events[0].composed === true);
  card.hass = Object.assign({}, hass, { states: Object.assign({}, hass.states, { 'sensor.t': S('71', '°F') }) });
  check('updates on a state change', $('v_temperature').textContent === '71');
}

// ---- Home Assistant formatting ----
{
  const { $ } = makeCard({ 'sensor.t': S('21.46', '°C') }, { temperature: 'sensor.t' }, { formatEntityState: () => '21,5 °C' });
  check('uses the formatted value without repeating the unit', $('v_temperature').textContent === '21,5' && $('u_temperature').textContent === '°C');
}

// ---- unavailable, unknown, missing ----
{
  const { card, $ } = makeCard(
    { 'sensor.t': S('unavailable', '°C'), 'sensor.h': S('unknown', '%') },
    { temperature: 'sensor.t', humidity: 'sensor.h', co2: 'sensor.gone' });
  check('unavailable shows a dash and a note', $('v_temperature').textContent === '—' && $('u_temperature').textContent === '' && $('k_temperature').textContent === 'Unavailable');
  check('unknown and missing are labelled', $('k_humidity').textContent === 'Unknown' && $('k_co2').textContent === 'Not found');
  check('subtitle says there is no data', $('st').textContent === 'No data');
  const events = [];
  card.addEventListener('hass-more-info', (e) => events.push(e));
  $('r_co2').dispatchEvent({ type: 'click' });
  check('a missing entity opens nothing', events.length === 0);
}

// ---- colour coding thresholds ----
{
  const level = (key, state, unit, cfg) => {
    const { $ } = makeCard({ 'sensor.x': S(state, unit) }, Object.assign({ [key]: 'sensor.x' }, cfg));
    return $('r_' + key).classList.contains('lvl') ? $('r_' + key).getAttribute('title') : null;
  };
  const cases = [
    ['co2', '999', 'ppm', 'Good'], ['co2', '1000', 'ppm', 'Ventilate'], ['co2', '2000', 'ppm', 'Ventilate'], ['co2', '2001', 'ppm', 'Poor'],
    ['pm2_5', '9.0', 'µg/m³', 'Good'], ['pm2_5', '9.1', 'μg/m³', 'Moderate'], ['pm2_5', '35.5', 'µg/m³', 'Unhealthy for sensitive groups'],
    ['pm2_5', '225.5', 'µg/m³', 'Hazardous'], ['pm10', '54.9', 'µg/m³', 'Good'], ['pm10', '55', 'µg/m³', 'Moderate'], ['pm10', '425', 'µg/m³', 'Hazardous'],
    ['aqi', '50', undefined, 'Good'], ['aqi', '151', undefined, 'Unhealthy'], ['aqi', '201', undefined, 'Very unhealthy'],
  ];
  cases.forEach(([k, v, u, want]) => check(`${k} ${v} is ${want}`, level(k, v, u) === want));
  check('no colour for an unexpected unit', level('co2', '900', 'mg/m³') === null);
  check('VOC, temperature and pressure are not colour-coded', level('voc', '5000', 'ppb') === null && level('temperature', '40', '°C') === null && level('pressure', '900', 'hPa') === null);
  check('color_coding:false disables colours', level('co2', '3000', 'ppm', { color_coding: false }) === null);
}

// ---- header ----
{
  const { card, $ } = makeCard(
    { 'sensor.c': S('800', 'ppm'), 'sensor.p': S('40', 'µg/m³'), 'sensor.b': S('47', '%') },
    { co2: 'sensor.c', pm2_5: 'sensor.p', battery: 'sensor.b' });
  check('subtitle names the worst reading', $('st').textContent === 'PM2.5: Unhealthy for sensitive groups');
  check('battery shows level and icon', $('v_battery').textContent === '47' && $('bic').getAttribute('icon') === 'mdi:battery-50');
  check('getCardSize grows with extra readings', card.getCardSize() === 4);
  const area = makeCard({ 'sensor.t': S('20', '°C') }, { temperature: 'sensor.t' },
    { entities: { 'sensor.t': { device_id: 'd' } }, devices: { d: { area_id: 'a' } }, areas: { a: { name: 'Office' } } });
  check('name defaults to the area', area.$('nm').textContent === 'Office');
  check('name option wins', makeCard({}, { temperature: 'sensor.t', name: 'Den' }).$('nm').textContent === 'Den');
}

// ---- escaping and appearance ----
{
  const { html } = makeCard({}, { temperature: 'sensor.t', icon: '"><img>', glass: false });
  check('icon is escaped', !html().includes('<img>'));
  check('glass:false renders the plain variant', html().includes('glass plain'));
}

// ---- config, picker, editor ----
{
  const throws = (cfg) => { try { new Card().setConfig(cfg); } catch (e) { return true; } return false; };
  check('setConfig requires at least one sensor', throws(undefined) && throws({}) && throws({ name: 'x' }) && !throws({ battery: 'sensor.b' }));
  const entry = (window.customCards || []).find((c) => c.type === 'glass-sensor-card');
  check('registers in window.customCards', entry && entry.preview === true);
  const states = { 'sensor.a': S('1', '%', 'humidity'), 'sensor.t': S('1', '°C', 'temperature'), 'sensor.h': S('1', '%', 'humidity') };
  const stub = Card.getStubConfig({ states, entities: { 'sensor.t': { device_id: 'd' }, 'sensor.h': { device_id: 'd' } } }, [], []);
  check('getStubConfig filters by device_class and prefers one device', stub.temperature === 'sensor.t' && stub.humidity === 'sensor.h');
  check('getStubConfig copes with no sensors', Object.keys(Card.getStubConfig({ states: {} })).length === 0);
  const form = Card.getConfigForm();
  const names = [];
  (function walk(list) { list.forEach((f) => (f.schema ? walk(f.schema) : names.push(f.name))); })(form.schema);
  check('editor form covers every sensor and option', ['temperature', 'humidity', 'co2', 'pm2_5', 'pm10', 'voc', 'aqi', 'pressure', 'battery', 'name', 'icon', 'glass', 'font'].every((n) => names.includes(n)));
  check('every editor field has a label', names.every((n) => form.computeLabel({ name: n })));
}

// ---- fixed rows and precision ----
{
  const cfg = { temperature: 'sensor.t' };
  const states = { 'sensor.t': S('20', '°C') };
  const root = (c) => makeCard(states, Object.assign({}, cfg, c)).html().match(/<ha-card[^>]*>/)[0];
  check('auto height has no fixed layout', !root({}).includes('fixed') && !root({ grid_options: { rows: 'auto' } }).includes('fixed'));
  check('a row count selects the fitting layout', root({ grid_options: { rows: 2 } }).includes('fixed') && root({ grid_options: { rows: 2 } }).includes('min-height:120px'));
  check('legacy layout_options rows work too', root({ layout_options: { grid_rows: 2 } }).includes('fixed'));
  check('two rows is the minimum', new Card().getGridOptions().min_rows === 2);
  const shown = (state, extra) => makeCard({ 'sensor.t': S(state, '%') }, cfg, extra).$('v_temperature').textContent;
  check('long raw decimals are rounded', shown('49.600000000000001') === '49.6' && shown('21.456789') === '21.46' && shown('0.001234') === '0.0012');
  check('short values are left alone', shown('19.50') === '19.50' && shown('1013') === '1013');
  const precision = { entities: { 'sensor.t': { display_precision: 0 } } };
  check('display precision is honoured', shown('49.600000000000001', precision) === '50');
  const seen = [];
  shown('49.600000000000001', { formatEntityState: (s) => { seen.push(s.state); return s.state + ' %'; } });
  check('Home Assistant formats the rounded value', seen[0] === '49.6');
}

const failed = results.filter(([, ok]) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);

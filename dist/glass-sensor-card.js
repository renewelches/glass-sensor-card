/*!
 * Glass Sensor Card for Home Assistant
 * Liquid glass sensor tile in the Casa Futura style: a header (icon, name,
 * air quality summary, battery), big temperature and humidity readings, and a
 * row of smaller readings for whatever else is configured. Tap a reading to
 * open its more-info dialog.
 *
 * Config (at least one sensor is required):
 *   type: custom:glass-sensor-card
 *   temperature: sensor.living_room_temperature
 *   humidity: sensor.living_room_humidity
 *   co2 / pm2_5 / pm10 / voc / aqi / pressure / battery: sensor.*   (optional)
 *   name: ''                     (optional, default: area or friendly name)
 *   icon: ''                     (optional, default: mdi:home-thermometer-outline)
 *   color_coding: true
 *   glass: true
 *   border_radius: 28
 *   text_color: null
 *   min_height: 0
 *   font: space_grotesk | theme | custom
 *   font_family: ''
 *
 * Released under the MIT License.
 */
(function () {
  'use strict';
  if (customElements.get('glass-sensor-card')) return;

  /* helpers */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(v) { var n = parseFloat(v); return isNaN(n) ? null : n; }
  function st(hass, id) { return hass && hass.states && id ? hass.states[id] : undefined; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rgb(v, fb) {
    if (Array.isArray(v) && v.length >= 3) return v.slice(0, 3).map(function (x) { return clamp(Math.round(+x || 0), 0, 255); }).join(',');
    if (typeof v === 'string') {
      var s = v.trim(), m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
      if (m) {
        var h = m[1].length === 3 ? m[1].replace(/(.)/g, '$1$1') : m[1];
        return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); }).join(',');
      }
      m = /^(?:rgba?\()?\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/i.exec(s);
      if (m) return [m[1], m[2], m[3]].map(function (x) { return clamp(+x, 0, 255); }).join(',');
    }
    return fb;
  }
  function rgbArr(s) { return String(s).split(',').map(Number); }
  function haptic(node, kind) {
    node.dispatchEvent(new CustomEvent('haptic', { detail: kind || 'light', bubbles: true, composed: true }));
  }

  var ACC = { cyan: '95,243,255', green: '92,242,166', amber: '255,198,92', orange: '255,150,80', red: '255,107,125', purple: '190,130,255', maroon: '214,80,120' };
  var FONT_URL = 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300;400;500;600;700&display=swap';
  function loadFont() {
    if (document.querySelector('link[data-gsc-font]') || document.querySelector('link[href*="family=Space+Grotesk"]')) return;
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = FONT_URL; l.setAttribute('data-gsc-font', '');
    document.head.appendChild(l);
  }
  function fontOf(c) {
    if (c.font === 'theme') return 'var(--ha-font-family-body, Roboto, sans-serif)';
    if (c.font === 'custom' && c.font_family) return c.font_family + ', system-ui, sans-serif';
    loadFont();
    return "'Space Grotesk', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  }


  /* sensors */

  // main readings are the big tiles, the rest the small ones; battery lives in the header
  var MAIN = [
    { key: 'temperature', label: 'Temperature', icon: 'mdi:thermometer' },
    { key: 'humidity', label: 'Humidity', icon: 'mdi:water-percent' }
  ];
  var EXTRA = [
    { key: 'co2', label: 'CO₂', icon: 'mdi:molecule-co2' },
    { key: 'pm2_5', label: 'PM2.5', icon: 'mdi:blur' },
    { key: 'pm10', label: 'PM10', icon: 'mdi:blur-linear' },
    { key: 'voc', label: 'VOC', icon: 'mdi:air-filter' },
    { key: 'aqi', label: 'AQI', icon: 'mdi:weather-windy' },
    { key: 'pressure', label: 'Pressure', icon: 'mdi:gauge' }
  ];
  var BATTERY = { key: 'battery', label: 'Battery', icon: 'mdi:battery' };
  var ALL = MAIN.concat(EXTRA, [BATTERY]);

  /* air quality levels: see "Colour coding" in the README for the sources */

  // US EPA AQI categories, in order
  var EPA = [
    { name: 'Good', color: ACC.green },
    { name: 'Moderate', color: ACC.amber },
    { name: 'Unhealthy for sensitive groups', color: ACC.orange },
    { name: 'Unhealthy', color: ACC.red },
    { name: 'Very unhealthy', color: ACC.purple },
    { name: 'Hazardous', color: ACC.maroon }
  ];
  // upper bound of each category but the last; values are truncated to `digits` first, as EPA does
  var SCALES = {
    pm2_5: { unit: 'ug/m3', digits: 1, max: [9.0, 35.4, 55.4, 125.4, 225.4] },
    pm10: { unit: 'ug/m3', digits: 0, max: [54, 154, 254, 354, 424] },
    aqi: { unit: null, digits: 0, max: [50, 100, 150, 200, 300] }
  };

  // returns { rank, name, color } or null when there is no documented scale for this reading
  function levelOf(key, value, unit) {
    if (value === null || value < 0) return null;
    if (key === 'co2') {
      // Wisconsin DHS: 1,000 to 2,000 ppm needs more fresh air, over 2,000 ppm is serious
      if (unit !== 'ppm') return null;
      if (value < 1000) return { rank: 0, name: 'Good', color: ACC.green };
      if (value <= 2000) return { rank: 1, name: 'Ventilate', color: ACC.amber };
      return { rank: 3, name: 'Poor', color: ACC.red };
    }
    var s = SCALES[key];
    // both the micro sign and the Greek mu are in use
    if (!s || (s.unit && String(unit).replace(/[µμ]/, 'u').replace('³', '3') !== s.unit)) return null;
    var f = Math.pow(10, s.digits), v = Math.floor(value * f + 1e-6) / f, i = 0;
    while (i < s.max.length && v > s.max[i]) i++;
    return { rank: i, name: EPA[i].name, color: EPA[i].color };
  }

  // without a display precision, cut long raw decimals such as 49.600000000000001
  function tidy(hass, id, s) {
    var raw = String(s.state), reg = hass.entities && hass.entities[id];
    if ((reg && num(reg.display_precision) !== null) || !/^-?\d+\.\d{3,}$/.test(raw)) return s;
    var n = Number(raw);
    return Object.assign({}, s, { state: String(Math.abs(n) < 1 ? Number(n.toPrecision(2)) : Math.round(n * 100) / 100) });
  }

  // the reading as shown: Home Assistant's own formatting and the entity's own unit
  function reading(hass, id) {
    var s = st(hass, id);
    if (!s) return { ok: false, value: '—', unit: '', note: 'Not found', number: null };
    if (s.state === 'unavailable' || s.state === 'unknown' || s.state === '') {
      return { ok: false, value: '—', unit: '', note: s.state === 'unavailable' ? 'Unavailable' : 'Unknown', number: null };
    }
    var unit = s.attributes.unit_of_measurement || '', shown = tidy(hass, id, s), text = String(shown.state);
    var reg = hass.entities && hass.entities[id], digits = reg ? num(reg.display_precision) : null, n = Number(s.state);
    if (digits !== null && isFinite(n)) text = n.toFixed(clamp(digits, 0, 20));
    if (hass.formatEntityState) { try { text = String(hass.formatEntityState(shown)); } catch (e) { /* ignore */ } }
    if (unit && text.slice(-unit.length) === unit) text = text.slice(0, -unit.length).trim();
    else if (hass.formatEntityState && text !== String(shown.state)) unit = '';
    return { ok: true, value: text, unit: unit, note: '', number: isFinite(n) ? n : null, rawUnit: s.attributes.unit_of_measurement || '' };
  }

  // the number of rows when a sections view gives the card a fixed height, else null
  function fixedRows(c) {
    var g = c.grid_options || {}, l = c.layout_options || {};
    return num(g.rows !== undefined ? g.rows : l.grid_rows);
  }

  function areaName(hass, id) {
    var e = hass && hass.entities && hass.entities[id];
    if (!e) return '';
    var d = e.device_id && hass.devices && hass.devices[e.device_id];
    var area = e.area_id || (d && d.area_id);
    return (area && hass.areas && hass.areas[area] && hass.areas[area].name) || '';
  }

  /* stylesheet */

  var CSS =
    ':host{display:block;height:100%}*{box-sizing:border-box}' +
    'button{font:inherit;color:inherit;border:0;background:none;padding:0;margin:0;cursor:pointer;outline:none;-webkit-tap-highlight-color:transparent}' +
    'ha-icon{display:inline-flex;align-items:center;justify-content:center;--mdc-icon-size:var(--ic,24px);width:var(--ic,24px);height:var(--ic,24px);flex:none}' +
    '.glass{position:relative;isolation:isolate;height:100%;box-sizing:border-box;border-radius:var(--cf-radius,28px);color:rgb(var(--cf-text,238,244,255));font-family:var(--cf-font);' +
    '  background:linear-gradient(155deg,rgba(255,255,255,.13) 0%,rgba(255,255,255,.05) 34%,rgba(255,255,255,.02) 60%,rgba(255,255,255,.085) 100%);' +
    '  -webkit-backdrop-filter:blur(30px) saturate(180%);backdrop-filter:blur(30px) saturate(180%);border:1px solid rgba(255,255,255,.15);' +
    '  box-shadow:inset 0 1px 0 rgba(255,255,255,.32),inset 0 -1px 0 rgba(255,255,255,.05),0 24px 64px rgba(0,0,0,.45);' +
    '  -webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}' +
    '.glass::before{content:"";position:absolute;top:0;left:0;right:0;bottom:0;border-radius:inherit;pointer-events:none;z-index:-1;' +
    '  background:radial-gradient(130% 75% at 0% -15%,rgba(255,255,255,.18),transparent 42%)}' +
    '.glass.plain{background:var(--ha-card-background,var(--card-background-color));-webkit-backdrop-filter:none;backdrop-filter:none;' +
    '  border:1px solid var(--divider-color,rgba(255,255,255,.12));box-shadow:var(--ha-card-box-shadow,none);color:var(--primary-text-color)}' +
    '.glass.plain::before{display:none}' +
    '.pc{display:flex;flex-direction:column;height:100%;padding:11px 16px 14px;gap:10px}' +
    '.hd{display:flex;align-items:center;gap:12px}' +
    '.orb{--ic:22px;width:38px;height:38px;border-radius:14px;flex:none;display:flex;align-items:center;justify-content:center;color:rgb(var(--a));' +
    '  background:radial-gradient(circle at 50% 30%,rgba(var(--a),.42),rgba(var(--a),.1) 72%);border:1px solid rgba(var(--a),.55);box-shadow:0 0 30px rgba(var(--a),.35)}' +
    '.tx{flex:1;min-width:0}.t,.s{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.t{font-size:19px;font-weight:600}.s{font-size:12px;opacity:.7;margin-top:2px}' +
    '.bat{--ic:16px;display:flex;align-items:center;gap:3px;flex:none;font-size:12px;opacity:.7;padding:6px 8px;border-radius:12px}' +
    '.main,.extra{display:grid;gap:10px}' +
    '.main{flex:1 0 auto;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr)}' +
    '.extra{grid-template-columns:repeat(auto-fit,minmax(68px,1fr))}' +
    '.rd{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-width:0;border-radius:20px;text-align:center;' +
    '  background:linear-gradient(160deg,rgba(255,255,255,.12),rgba(255,255,255,.035));border:1px solid rgba(255,255,255,.14);' +
    '  box-shadow:inset 0 1px 0 rgba(255,255,255,.22),0 12px 28px rgba(0,0,0,.35);transition:all .3s}' +
    '.rd:active{transform:scale(.97)}' +
    '.main .rd{padding:12px 8px}.extra .rd{padding:8px 6px;border-radius:16px}' +
    '.k{--ic:14px;display:flex;align-items:center;gap:4px;max-width:100%;font-size:11px;opacity:.6;white-space:nowrap;overflow:hidden}' +
    '.v{max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:16px;font-weight:600}' +
    '.main .v{font-size:32px;line-height:1.15;font-weight:500}' +
    '.u{font-size:.55em;font-weight:500;opacity:.65;margin-left:2px}' +
    '.rd.lvl{background:linear-gradient(160deg,rgba(var(--l),.34),rgba(var(--l),.1));border-color:rgba(var(--l),.7)}' +
    '.na .v{opacity:.5}' +
    '.glass.plain .rd{background:none;border-color:var(--divider-color,rgba(127,127,127,.3));box-shadow:none}' +
    '.glass.plain .rd.lvl{background:rgba(var(--l),.18);border-color:rgb(var(--l))}' +
    '.glass{container-type:inline-size}' +
    // narrow cards: tighter header and side-by-side tiles so names and values are not cut off
    '@container (max-width:260px){.hd{gap:8px}.orb{--ic:18px;width:30px;height:30px;border-radius:11px}.t{font-size:15px}.pc{padding-left:12px;padding-right:12px}' +
      '.main{gap:6px}.main:not(.one) .rd{padding-left:1px;padding-right:1px}.main:not(.one) .k{--ic:10px;font-size:9.5px;gap:1px}.main:not(.one) .v{font-size:21px}.extra .v{font-size:14px}.extra .rd{padding-left:2px;padding-right:2px}}' +
    '@container (max-width:175px){.main:not(.one) .v{font-size:17px}.main:not(.one) .k ha-icon{display:none}.bat ha-icon{display:none}}' +
    // fixed height (sections view with a row count): fit the content to the card
    '.glass.fixed{container-type:size;overflow:hidden}' +
    '.fixed .pc{min-height:0;overflow:hidden}.fixed .hd{flex:none}' +
    '.fixed .main{flex:1 1 0;min-height:0;grid-auto-rows:minmax(0,1fr)}.fixed .main .rd{min-height:0;overflow:hidden}' +
    '.fixed .extra{min-height:0;overflow:hidden}' +
    // extra readings become small chips; whole rows that do not fit are hidden, worst levels come first
    '@container (max-height:399px){' +
      '.fixed .extra{display:flex;flex:none;flex-wrap:wrap;align-content:flex-start;gap:5px;max-height:135px}' +
      '.fixed .extra .rd{flex:1 0 62px;height:30px;order:var(--o,0);gap:0;padding:1px 4px;border-radius:10px;box-shadow:none}' +
      '.fixed .extra .k{--ic:10px;font-size:9px;line-height:12px}.fixed .extra .v{font-size:12px;line-height:14px}' +
    '}' +
    '@container (max-height:280px){.fixed .extra{max-height:100px}}' +
    '@container (max-height:215px){.fixed .extra{max-height:65px}' +
      // main and extra readings together: shrink the header and big tiles already at three rows
      '.fixed.mix .pc{gap:6px}.fixed.mix .hd{height:30px}.fixed.mix .s{display:none}.fixed.mix .main .rd{flex-direction:row;gap:4px;padding:0 3px}' +
      '.fixed.mix .main .rd:not(.na) .k span{display:none}.fixed.mix .main .v{font-size:20px}}' +
    // two rows (about 120px)
    '@container (max-height:150px){' +
      '.fixed .pc{padding:7px 10px 8px;gap:5px}' +
      '.fixed .hd{gap:8px;height:26px}.fixed .orb{--ic:16px;width:26px;height:26px;border-radius:9px;box-shadow:0 0 14px rgba(var(--a),.35)}' +
      '.fixed .t{font-size:14px}.fixed .s{display:none}.fixed .bat{--ic:13px;font-size:11px;padding:0}' +
      '.fixed .main{gap:6px}.fixed .main .rd{flex-direction:row;gap:5px;padding:0 6px;border-radius:14px;box-shadow:none}' +
      '.fixed .main .k{flex:0 1 auto;min-width:14px}.fixed .main .rd:not(.na) .k span{display:none}' +
      '.fixed .main .v{font-size:22px;flex:none}.fixed .main.one .v{font-size:30px}' +
      '.fixed .extra{max-height:30px}' +
    '}' +
    // narrow two-up tiles: the value needs the room more than the icon
    '@container (max-height:215px) and (max-width:230px){.fixed.mix .main .k{display:none}.fixed.mix .main .v{font-size:18px}}' +
    '@container (max-height:150px) and (max-width:230px){.fixed .main:not(.one) .k{display:none}.fixed .main:not(.one) .v{font-size:20px}}' +
    '@container (max-height:215px) and (max-width:175px){.fixed .main:not(.one) .v{font-size:16px}}';

  var DEF = {
    name: '', icon: '', color_coding: true,
    glass: true, border_radius: 28, text_color: null, min_height: 0,
    font: 'space_grotesk', font_family: ''
  };

  /* visual editor: Home Assistant's built-in form */

  var LABELS = {
    name: 'Name', icon: 'Icon', color_coding: 'Colour-code air quality', glass: 'Glass style',
    border_radius: 'Border radius', min_height: 'Minimum height', text_color: 'Text color (#rrggbb)',
    font: 'Font', font_family: 'Custom font family'
  };
  ALL.forEach(function (d) { LABELS[d.key] = d.label; });
  var CLASSES = {
    temperature: 'temperature', humidity: 'humidity', co2: 'carbon_dioxide', pm2_5: 'pm25', pm10: 'pm10',
    voc: ['volatile_organic_compounds', 'volatile_organic_compounds_parts'], aqi: 'aqi',
    pressure: ['pressure', 'atmospheric_pressure'], battery: 'battery'
  };

  function configForm() {
    function sensor(d) { return { name: d.key, selector: { entity: { filter: { domain: 'sensor', device_class: CLASSES[d.key] } } } }; }
    function px(name, max) { return { name: name, default: DEF[name], selector: { number: { min: 0, max: max, mode: 'box', unit_of_measurement: 'px' } } }; }
    return {
      schema: MAIN.map(sensor).concat([
        { type: 'expandable', name: '', flatten: true, title: 'More sensors', schema: EXTRA.concat([BATTERY]).map(sensor) },
        { name: 'name', selector: { text: {} } },
        { name: 'icon', selector: { icon: {} } },
        { type: 'expandable', name: '', flatten: true, title: 'Appearance', schema: [
          { name: 'color_coding', default: true, selector: { boolean: {} } },
          { name: 'glass', default: true, selector: { boolean: {} } },
          px('border_radius', 64),
          px('min_height', 1000),
          { name: 'text_color', selector: { text: {} } },
          { name: 'font', default: DEF.font, selector: { select: { mode: 'dropdown', options: [
            { value: 'space_grotesk', label: 'Space Grotesk' }, { value: 'theme', label: 'Theme font' }, { value: 'custom', label: 'Custom' }
          ] } } },
          { name: 'font_family', selector: { text: {} } }
        ] }
      ]),
      computeLabel: function (s) { return LABELS[s.name]; }
    };
  }

  /* card */

  class GlassSensorCard extends HTMLElement {
    static getConfigForm() { return configForm(); }
    static getStubConfig(hass, entities, entitiesFallback) {
      var states = (hass && hass.states) || {}, registry = (hass && hass.entities) || {};
      var ids = (entities || []).concat(entitiesFallback || [], Object.keys(states));
      function find(cls, device) {
        return ids.filter(function (e) {
          return e.indexOf('sensor.') === 0 && states[e] && states[e].attributes.device_class === cls &&
            (!device || (registry[e] && registry[e].device_id === device));
        })[0];
      }
      var out = {}, t = find('temperature');
      var device = t && registry[t] && registry[t].device_id;
      var hum = (device && find('humidity', device)) || find('humidity');
      if (t) out.temperature = t;
      if (hum) out.humidity = hum;
      return out;
    }
    constructor() { super(); this.attachShadow({ mode: 'open' }); }
    setConfig(c) {
      if (!c || !ALL.some(function (d) { return c[d.key]; })) throw new Error('at least one sensor entity is required');
      this._config = Object.assign({}, DEF, c);
      this._built = false;
      if (this._hass) { this._build(); this._update(); }
    }
    set hass(h) {
      var old = this._hass, c = this._config; this._hass = h;
      if (!c) return;
      if (!this._built) { this._build(); this._update(); return; }
      if (!old || old.locale !== h.locale || ALL.some(function (d) { return c[d.key] && old.states[c[d.key]] !== h.states[c[d.key]]; })) this._update();
    }
    getCardSize() { return this._config && EXTRA.some(this._has, this) ? 4 : 3; }
    getGridOptions() { return { columns: 6, rows: 'auto', min_columns: 6, min_rows: 2 }; }
    _has(d) { return !!this._config[d.key]; }
    _$(id) { return this.shadowRoot.getElementById(id); }
    _moreInfo(key) {
      var id = this._config[key];
      if (!st(this._hass, id)) return;
      haptic(this);
      this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: id } }));
    }
    _build() {
      var c = this._config, self = this;
      var main = MAIN.filter(this._has, this), extra = EXTRA.filter(this._has, this);
      function tile(d) {
        return '<button class="rd" id="r_' + d.key + '"><span class="k"><ha-icon icon="' + d.icon + '"></ha-icon><span id="k_' + d.key + '"></span></span>' +
          '<span class="v"><span id="v_' + d.key + '"></span><span class="u" id="u_' + d.key + '"></span></span></button>';
      }
      var rows = fixedRows(c);
      // the minimum keeps a fixed card from collapsing where the view gives it no height (56px rows, 8px gaps)
      var minHeight = Math.max(num(c.min_height) || 0, rows ? rows * 64 - 8 : 0);
      this.shadowRoot.innerHTML = '<style>' + CSS + '</style>' +
        '<ha-card class="glass' + (c.glass === false ? ' plain' : '') + (rows ? ' fixed' : '') + (main.length && extra.length ? ' mix' : '') + '" id="root"' + (minHeight ? ' style="min-height:' + minHeight + 'px"' : '') + '>' +
        '<div class="pc">' +
          '<div class="hd">' +
            '<div class="orb"><ha-icon icon="' + esc(c.icon || 'mdi:home-thermometer-outline') + '"></ha-icon></div>' +
            '<div class="tx"><div class="t" id="nm"></div><div class="s" id="st"></div></div>' +
            (c.battery ? '<button class="bat" id="r_battery"><ha-icon id="bic" icon="mdi:battery"></ha-icon><span id="v_battery"></span><span id="u_battery"></span></button>' : '') +
          '</div>' +
          (main.length ? '<div class="main' + (main.length === 1 ? ' one' : '') + '">' + main.map(tile).join('') + '</div>' : '') +
          (extra.length ? '<div class="extra">' + extra.map(tile).join('') + '</div>' : '') +
        '</div>' +
        '</ha-card>';
      var root = this._$('root');
      root.style.setProperty('--cf-font', fontOf(c));
      root.style.setProperty('--cf-radius', clamp(num(c.border_radius) == null ? 28 : num(c.border_radius), 0, 64) + 'px');
      root.style.setProperty('--cf-text', rgb(c.text_color, '238,244,255'));
      root.style.setProperty('--a', ACC.cyan);
      ALL.filter(this._has, this).forEach(function (d) {
        self._$('r_' + d.key).addEventListener('click', function () { self._moreInfo(d.key); });
      });
      this._built = true;
    }
    _update() {
      var c = this._config, h = this._hass, self = this, worst = null, worstLabel = '', down = 0;
      var used = ALL.filter(this._has, this);
      used.forEach(function (d) {
        var r = reading(h, c[d.key]), el = self._$('r_' + d.key);
        var level = c.color_coding !== false && r.ok ? levelOf(d.key, r.number, r.rawUnit) : null;
        if (!r.ok) down++;
        self._$('v_' + d.key).textContent = r.value;
        self._$('u_' + d.key).textContent = r.unit;
        el.classList.toggle('na', !r.ok);
        el.setAttribute('aria-label', d.label + ': ' + (r.note || (r.value + ' ' + r.unit).trim()) + (level ? ', ' + level.name : ''));
        el.setAttribute('title', r.note || (level ? level.name : ''));
        if (d === BATTERY) {
          var p = r.number, step = p === null ? null : clamp(Math.round(p / 10) * 10, 0, 100);
          self._$('bic').setAttribute('icon', step === null || step === 100 ? 'mdi:battery' : step === 0 ? 'mdi:battery-outline' : 'mdi:battery-' + step);
          return;
        }
        self._$('k_' + d.key).textContent = r.note || d.label;
        el.classList.toggle('lvl', !!level);
        if (level) el.style.setProperty('--l', level.color);
        el.style.setProperty('--o', level ? -level.rank : 0);
        if (level && (!worst || level.rank > worst.rank)) { worst = level; worstLabel = d.label; }
      });
      var first = used[0], s = st(h, c[first.key]);
      this._$('nm').textContent = c.name || areaName(h, c[first.key]) || (s && s.attributes.friendly_name) || c[first.key];
      var sub = down === used.length ? 'No data' : worst ? (worst.rank ? worstLabel + ': ' + worst.name : 'Air quality: Good') : '';
      this._$('st').textContent = sub;
      this._$('st').hidden = !sub;
      this._$('root').style.setProperty('--a', worst ? worst.color : ACC.cyan);
    }
  }
  customElements.define('glass-sensor-card', GlassSensorCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: 'glass-sensor-card',
    name: 'Glass Sensor Card',
    description: 'Compact liquid glass card for temperature, humidity and air quality.',
    preview: true,
    documentationURL: 'https://github.com/renewelches/glass-sensor-card'
  });
})();

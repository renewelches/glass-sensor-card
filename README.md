# Glass Sensor Card

[![Validate](https://github.com/renewelches/glass-sensor-card/actions/workflows/validate.yml/badge.svg)](https://github.com/renewelches/glass-sensor-card/actions/workflows/validate.yml) [![Release](https://github.com/renewelches/glass-sensor-card/actions/workflows/release.yml/badge.svg)](https://github.com/renewelches/glass-sensor-card/actions/workflows/release.yml)

A compact liquid-glass sensor card for Home Assistant, in the same style as the
[Glass Light Card](https://github.com/renewelches/glass-light-card) and the
[Glass Calendar Card](https://github.com/renewelches/glass-calendar-card).

![Three cards: temperature and humidity, all sensors, and an unavailable sensor](docs/screenshot.png)

*Screenshot of `demo/index.html` with made-up values, not of a Home Assistant dashboard.*

- Big temperature and humidity readings; smaller tiles for CO₂, PM2.5, PM10, VOC, AQI and pressure; battery in the header
- Only configured sensors take space
- Values and units come from your entities
- Tap a reading to open its more-info dialog
- Colour-coded air quality, based on published thresholds

## Install

Add `https://github.com/renewelches/glass-sensor-card` as a custom repository
(Marketplace / HACS, category **Dashboard**), then install **Glass Sensor Card**
and reload the browser (`Ctrl + F5`). HACS installs from releases or the default
branch, so this needs the card to be on `main`.

Or manually: copy `dist/glass-sensor-card.js` into `config/www/`, then add it as
a JavaScript module resource:

```yaml
url: /local/glass-sensor-card.js
type: module
```

## Usage

Add the card from the dashboard's **Add card** picker (search for **Glass Sensor
Card**) and configure it in the visual editor, or write the YAML yourself:

```yaml
type: custom:glass-sensor-card
temperature: sensor.living_room_temperature
humidity: sensor.living_room_humidity
```

All options:

| Option | Default | Description |
| --- | --- | --- |
| `temperature`, `humidity` | | Sensor entities, shown large |
| `co2`, `pm2_5`, `pm10`, `voc`, `aqi`, `pressure` | | Sensor entities, shown small |
| `battery` | | Sensor entity in percent, shown in the header |
| `name` | area, else friendly name | Title, taken from the first configured sensor |
| `icon` | `mdi:home-thermometer-outline` | Header icon |
| `color_coding` | `true` | Colour air quality readings |
| `glass` | `true` | `false` uses your theme's card style |
| `border_radius` | `28` | Pixels, 0 to 64 |
| `min_height` | `0` | Pixels |
| `text_color` | | `#rrggbb` |
| `font` | `space_grotesk` | `space_grotesk`, `theme` or `custom` |
| `font_family` | | Used with `font: custom` |

At least one sensor is required.

## Sizing

By default the card is as tall as its content. In a sections view you can give it
a row count, down to 2 rows (120 px); the layout then shrinks to fit:

- At 2 rows the header and values are smaller, the subtitle is hidden, and the
  tiles drop their text labels.
- Extra readings become small chips. Those that do not fit are hidden, with the
  worst air quality levels listed first. At 2 rows and 6 columns that is about
  two chips; give the card more rows or columns to see them all.
- Values without a display precision are rounded to at most two decimals (two
  significant digits below 1).

## Colour coding

The header names the worst colour-coded reading. These colours are a quick
indication, not a health or safety assessment. **This is not a safety alarm.**

**CO₂** (only when the unit is `ppm`), following the
[Wisconsin Department of Health Services](https://www.dhs.wisconsin.gov/chemical/carbondioxide.htm).
The level names are this card's own.

| ppm | Level |
| --- | --- |
| below 1000 | Good (green) |
| 1000 to 2000 | Ventilate (amber) |
| above 2000 | Poor (red) |

**PM2.5, PM10** (only when the unit is `µg/m³`) **and AQI** use the US EPA
categories and [AQI breakpoints](https://aqs.epa.gov/aqsweb/documents/codetables/aqi_breakpoints.html):

| Level | Colour | AQI | PM2.5 | PM10 |
| --- | --- | --- | --- | --- |
| Good | green | 0–50 | 0.0–9.0 | 0–54 |
| Moderate | amber | 51–100 | 9.1–35.4 | 55–154 |
| Unhealthy for sensitive groups | orange | 101–150 | 35.5–55.4 | 155–254 |
| Unhealthy | red | 151–200 | 55.5–125.4 | 255–354 |
| Very unhealthy | purple | 201–300 | 125.5–225.4 | 355–424 |
| Hazardous | maroon | above 300 | above 225.4 | above 424 |

Two caveats:

- EPA defines the PM breakpoints for **24-hour averages**. The card applies them
  to the entity's current value, so short spikes (cooking, candles) look worse
  than the official index would.
- The `aqi` colours assume your entity reports the **US** AQI. Other indices
  (European, or a vendor's own score) use different scales; set
  `color_coding: false` for those. This switches off all colours.

VOC, temperature, humidity and pressure are not colour-coded: VOC sensors report
incompatible units and indices.

## Development

```sh
node --check dist/glass-sensor-card.js
node test/smoke.js
node scripts/external-urls.mjs
```

Open `demo/index.html` to see the card without Home Assistant. See
[CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT

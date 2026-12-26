// Expected outputs from the current app's geoparse.js for GeoCheck.kt. Usage: node native/sandbox/geo-fixtures.mjs <out.json>
import { writeFileSync } from 'node:fs';
import { parseCoordinates, resolveShortLink } from '../../src/js/geoparse.js';

const inputs = [
  '11.2416, 76.9632', '11.2416 76.9632', '11.2416;76.9632', '-33.8688,151.2093', '  40.7128 , -74.0060  ', '0,0', '90,180', '-90,-180',
  '91,10', '10,181', 'abc', '', '   ', '12', '12,13,14', '1e3,5',
  '11.2416°N, 76.9632°E', '11.2416 N 76.9632 E', '33.8688 S, 151.2093 E', '40.7 n 74.0 w', '11.24° S 76.96° W',
  'geo:11.2416,76.9632', 'GEO:-1.5,2.5?q=x', 'geo:95,10',
  'https://www.google.com/maps/place/Ooty+Lake/@11.4064,76.6932,15z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d11.4100!4d76.6950',
  'https://www.google.com/maps/@11.4064,76.6932,15z', 'https://maps.google.com/?q=11.4064,76.6932', 'https://www.google.com/maps?ll=11.5,76.5&z=10',
  'https://www.google.com/maps/dir/?api=1&destination=12.9716,77.5946', 'https://www.google.com/maps/place/12.9716,77.5946',
  'https://www.google.com/maps/place/Caf%C3%A9+Roma/@41.9,12.5,17z', 'look here https://maps.google.com/?q=1.5,2.5). thanks',
  'https://maps.app.goo.gl/abc123', 'https://goo.gl/maps/xyz', 'https://goo.gl/other/xyz', 'https://example.com/page', 'https://www.google.com/maps/place/Nowhere',
  'https://www.google.com/maps/@95.0,10.0,15z', 'https://www.openstreetmap.org/?mlat=11.2&mlon=76.9',
];
const cases = inputs.map((text) => {
  const r = parseCoordinates(text);
  const out = { text, ok: !!r.ok };
  if (r.ok) { out.lat = r.lat; out.lng = r.lng; out.name = r.name || ''; }
  else if (r.short) { out.short = r.url; }
  else { out.error = r.error || ''; out.empty = !!r.empty; }
  return out;
});
const pts = [[11.2416, 76.9632], [-33.8688, 151.2093], [0, 0], [-0.0000005, 0.0000005], [12.3456785, -65.4321095], [89.9999995, -179.9999995], [1.0000005, 2.0000015], [40.7128, -74.006]];
const text = pts.map(([lat, lng]) => ({ lat, lng,
  degrees: `${Math.abs(lat).toFixed(6)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(6)}° ${lng >= 0 ? 'E' : 'W'}`,
  decimal: `${lat.toFixed(6)}, ${lng.toFixed(6)}` }));
// Short links: each chain maps an address to [status, Location]; a missing address cannot be reached.
const S = 'https://maps.app.goo.gl/abc';
const pin = 'https://www.google.com/maps/place/Ooty+Lake/@11.4,76.6,15z/data=!8m2!3d11.41!4d76.695';
const chains = [
  { [S]: [302, pin] },
  { [S]: [302, 'https://www.google.com/a'], 'https://www.google.com/a': [301, '/maps/@11.5,76.5,15z'] },
  { [S]: [302, 'https://maps.google.co.in/x'], 'https://maps.google.co.in/x': [200, ''] },
  { [S]: [200, ''] }, { [S]: [302, ''] }, { [S]: [404, ''] }, {},
  { [S]: [302, 'https://example.com/x'] }, { [S]: [302, 'https://google.com.evil.com/x'] }, { [S]: [302, 'https://notgoogle.com/x'] },
  { [S]: [302, 'http://www.google.com/x'] }, { [S]: [302, 'https://example.com/?q=1.5,2.5'] },
  { [S]: [302, 'https://www.google.com/x'], 'https://www.google.com/x': [302, S] },
  { [S]: [302, 'https://www.google.com/maps?q=95,10'] },
  { [S]: [302, 'https://maps.google.com/?q=1.5,2.5&q=3,4'] }, { [S]: [302, 'https://maps.google.com/?x=a|b&q=1.5,2.5'] },
];
const links = [];
for (const chain of chains) for (const url of [S, 'http://maps.app.goo.gl/abc', 'https://goo.gl/maps/abc']) {
  if (url !== S && chain !== chains[0]) continue;
  const asked = [];
  const r = await resolveShortLink(url, async (u) => {
    asked.push(u);
    const a = chain[u] || (u === 'https://goo.gl/maps/abc' ? chain[S] : null);
    if (!a) throw new Error('offline');
    return { status: a[0], headers: a[1] ? { Location: a[1] } : {}, url: u };
  });
  links.push({ url, chain, asked, ok: !!r.ok, ...(r.ok ? { lat: r.lat, lng: r.lng, name: r.name || '' } : { error: r.error }) });
}
writeFileSync(process.argv[2], JSON.stringify({ cases, text, links }));

// Test broker MQTT công cộng từ VM (qua proxy của VM nếu có).
const mqtt = require('mqtt');
let agent;
try { const { HttpsProxyAgent } = require('https-proxy-agent');
  if (process.env.https_proxy) agent = new HttpsProxyAgent(process.env.https_proxy);
} catch {}
const brokers = ['wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
(async () => { for (const url of brokers) { await new Promise(res => {
  const c = mqtt.connect(url, { connectTimeout: 8000, wsOptions: agent ? { agent } : undefined,
    clientId: 'cbt-test-' + Math.random().toString(16).slice(2) });
  const to = setTimeout(() => { console.log(url, 'TIMEOUT'); c.end(true); res(); }, 10000);
  c.on('connect', () => c.subscribe('cbt/TEST42/ctl',
    () => c.publish('cbt/TEST42/ctl', JSON.stringify({ t: 'hello', n: 42 }))));
  c.on('message', (t, m) => { console.log(url, 'ROUNDTRIP OK', t, m.toString());
    clearTimeout(to); c.end(true); res(); });
  c.on('error', e => { console.log(url, 'ERR', e.message);
    clearTimeout(to); c.end(true); res(); });
}); } })();

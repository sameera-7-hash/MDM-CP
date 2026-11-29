/* Pre-viva check (#/check): is everything ready for phones to vote?
 * Shows this computer's LAN address and a QR code for it, counts the phones
 * that have reached the server, and explains the usual fixes if none has
 * after a minute. Everything here works without internet.
 */

let checkTimer = null;

async function renderCheck() {
  clearInterval(checkTimer);
  const started = Date.now();
  const net = await api("/network").catch(() => ({ addresses: [], port: location.port }));
  const port = net.port && net.port !== 80 ? `:${net.port}` : "";
  const ip = net.addresses[0];
  const hosted = Boolean(net.hosted);
  const url = ip && !hosted ? `${location.protocol}//${ip}${port}/#/` : `${location.origin}/#/`;
  const reachable = hosted || (ip ? await fetch(`${location.protocol}//${ip}${port}/api/health`, { mode: "no-cors", cache: "no-store" }).then(() => true, () => false) : false);
  const fontsOk = document.fonts ? await document.fonts.ready.then(() => document.fonts.check('600 16px "Fraunces"') && document.fonts.check('16px "IBM Plex Sans"')) : true;

  app.innerHTML = `
    <section class="hero">
      <div class="eyebrow">Before the viva</div>
      <h1>Pre-viva check</h1>
      <p>${hosted ? "FairVote is running online, so phones on any network (Wi-Fi or mobile data) can join. Scan the QR code with a phone to try it." : "Open this page on the projector laptop, then scan the QR code with one or two phones. When a phone appears below, live voting will work."}</p>
    </section>
    <div class="grid grid-2 check-grid">
      <section class="card" aria-labelledby="chk-net">
        <h2 id="chk-net">1. Network address</h2>
        <ul class="checklist">
          ${hosted ? `<li class="ok"><span class="tick pass" aria-hidden="true">✓</span> Hosted online at <code>${esc(location.host)}</code>: no Wi-Fi or firewall setup needed.</li>` : `<li class="${ip ? "ok" : "bad"}"><span class="tick ${ip ? "pass" : "fail"}" aria-hidden="true">${ip ? "✓" : "✗"}</span>
            ${ip ? `LAN address found: <code>${esc(ip)}${esc(port)}</code>` : "No LAN address. Connect this laptop to Wi-Fi or a phone hotspot."}</li>
          <li class="${reachable ? "ok" : "bad"}"><span class="tick ${reachable ? "pass" : "fail"}" aria-hidden="true">${reachable ? "✓" : "✗"}</span>
            ${reachable ? "The server answers on that address." : "The server does not answer on the LAN address. Start it with <code>--host 0.0.0.0</code>."}</li>`}
          <li class="ok"><span class="tick pass" aria-hidden="true">✓</span> QR library is served by this app (works offline).</li>
          <li class="${fontsOk ? "ok" : "bad"}"><span class="tick ${fontsOk ? "pass" : "fail"}" aria-hidden="true">${fontsOk ? "✓" : "✗"}</span>
            ${fontsOk ? "Fonts are served by this app (work offline)." : "Fonts did not load; the page will use fallback fonts."}</li>
        </ul>
        <p class="live-url mono">${esc(url)}</p>
      </section>
      <section class="card check-qr" aria-labelledby="chk-qr">
        <h2 id="chk-qr">2. Scan with a phone</h2>
        <div class="qr-box" id="check-qr"><div class="qr-placeholder" aria-hidden="true"></div></div>
        <p class="muted small">Opens FairVote on the phone. Any page counts.</p>
      </section>
    </div>
    ${hosted ? "" : `<section class="card section" aria-labelledby="chk-dev">
      <h2 id="chk-dev">3. Phones connected <span class="count-badge" id="dev-count">0</span></h2>
      <p class="muted small">Devices other than this laptop that reached the server in the last 10 minutes. Only the last part of each address is shown.</p>
      <ul class="device-list" id="dev-list" aria-live="polite"></ul>
      <div class="live-warn" id="fw-hint" hidden>
        <strong>No phone has connected after a minute.</strong> The usual causes, most likely first:
        <ol>
          <li><strong>Windows Firewall.</strong> Open <em>Windows Security → Firewall &amp; network protection → Allow an app through firewall</em>, find <em>Python</em>, and tick <em>Private</em>. Also make sure this Wi-Fi network is set to <em>Private</em>, not <em>Public</em>.</li>
          <li><strong>Server only on localhost.</strong> Restart with <code>uvicorn backend.main:app --host 0.0.0.0 --port 8000</code>.</li>
          <li><strong>Campus Wi-Fi isolates devices.</strong> Turn on your phone's hotspot and connect the laptop and the evaluators' phones to it.</li>
        </ol>
      </div>
    </section>`}`;

  loadQR().then((qrcode) => {
    const box = document.getElementById("check-qr");
    if (box) box.innerHTML = qrSVG(qrcode, url, `QR code for ${url}`);
  }, () => {
    const box = document.getElementById("check-qr");
    if (box) box.innerHTML = `<p class="small muted qr-fail">QR code unavailable. Type the address instead.</p>`;
  });

  const poll = async () => {
    if (!document.getElementById("dev-list")) return clearInterval(checkTimer);
    const r = await api("/devices").catch(() => null);
    if (!r) return;
    document.getElementById("dev-count").textContent = r.devices.length;
    document.getElementById("dev-list").innerHTML = r.devices.length
      ? r.devices.map((d) => `<li><span class="pulse" aria-hidden="true"></span> Device ${esc(d.device)} <span class="muted small">· ${d.seconds_ago < 5 ? "just now" : `${d.seconds_ago} s ago`}</span></li>`).join("")
      : `<li class="muted">Waiting for a phone…</li>`;
    document.getElementById("fw-hint").hidden = r.devices.length > 0 || Date.now() - started < 60000;
  };
  poll();
  checkTimer = setInterval(poll, 3000);
}

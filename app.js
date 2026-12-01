// Runs inside Shopify admin. Data comes straight from the Admin API through App Bridge (no server).
(function () {
  const CONFIG = window.ROAST_CONFIG;
  const $ = (id) => document.getElementById(id);
  document.getElementById("sheet-css").textContent = RoastRender.CSS;
  $("days").value = String(CONFIG.lookbackDays);

  async function gql(query, variables) {
    const res = await fetch(`shopify:admin/api/${CONFIG.apiVersion}/graphql.json`, {
      method: "POST",
      body: JSON.stringify({ query, variables }),
    });
    if (!res.ok) throw new Error(`Shopify returned ${res.status}`);
    return res.json();
  }

  let html = "";
  let lastSheet = null;
  let printUrl = "";
  async function load() {
    $("status").textContent = "Pulling open orders from Shopify…";
    $("refresh").disabled = true;
    try {
      const { orders, truncated, warnings } = await RoastSheet.fetchOrders(gql, CONFIG);
      const sheet = RoastSheet.buildSheet(orders, { config: CONFIG, truncated, warnings, lookbackDays: parseInt($("days").value, 10) });
      lastSheet = sheet;
      printUrl = "";
      buildPrintUrl(sheet).then((u) => { printUrl = u; }).catch(() => {});
      html = RoastRender.render(sheet, CONFIG);
      $("paper").innerHTML = html;
      fit();
      $("status").textContent = `Pulled ${new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })} · ${sheet.orders.length} orders · ${sheet.totals.batches} batches · ${Math.round(sheet.totals.roastedLb)} lb roasted`;
    } catch (e) {
      $("paper").innerHTML = `<div class="err">Couldn't load orders: ${String(e.message || e)}<br>Check that your staff account has access to orders, then press Refresh.</div>`;
      $("status").textContent = "Load failed";
    } finally {
      $("refresh").disabled = false;
    }
  }

  // Standalone printable page in a new tab — fallback if printing inside the admin frame is blocked.
  // Print from a standalone letter-size page (print.html on the same site). Printing inside Shopify
  // admin, especially the iPhone app, prints the whole admin screen with the sheet in a phone-width column.
  // The sheet's data rides in the link's #fragment, which never leaves the browser.
  function toB64Url(bytes) {
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  async function packSheet(sheet) {
    const raw = new TextEncoder().encode(JSON.stringify(sheet));
    if (window.CompressionStream) {
      const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate-raw"));
      const buf = new Uint8Array(await new Response(stream).arrayBuffer());
      return "z" + toB64Url(buf);
    }
    return "j" + toB64Url(raw);
  }
  async function buildPrintUrl(sheet) {
    const url = new URL("print.html", location.href);
    url.search = "";
    url.hash = "d=" + (await packSheet(sheet));
    return url.toString();
  }
  // Opened straight from the tap (no awaiting), so phones don't treat it as a blocked pop-up.
  // In Shopify admin, App Bridge sends full https links opened with window.open to the browser.
  function openPrint() {
    if (!printUrl) { $("status").textContent = "Still preparing the print page. Tap Print again in a second."; return; }
    window.open(printUrl, "_blank");
  }

  function fit() {
    RoastRender.fitPages(document);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => RoastRender.fitPages(document));
  }

  $("refresh").addEventListener("click", load);
  $("days").addEventListener("change", load);
  $("print").addEventListener("click", () => {
    openPrint();
  });
  load();
})();
